// The rules of the quick search (#404): which kinds each role may look through, what matches the typed words, and
// where a result leads. The lists come from the same endpoints as the pages, so a role never sees more here than there.
import { countWords } from '../countWords.mjs';
import { formatNum } from '../dailyWorkbenchHelpers.mjs';
import { matchesProduct } from '../productFilters.mjs';
import { productCode } from '../productCode.mjs';
import { holdsPhone, holdsWords } from '../searchText.mjs';
import { formatCurrency } from '../staffCurrency.mjs';
import { contact, label, matchesSearch, merchandiseOrder, stateOf } from '../staff-orders/labels.js';

/** Rows of one kind before «عرض الكل». */
export const SHOWN = 5;

/* The parts of a page that carry a name of their own, so «التحويلات» is found without knowing its page. The part that
   a page opens on is the page itself. */
const PARTS = {
  admin: {
    products: [['warehouse', 'المخزون والمستودع', 'Inventory & Warehouse'], ['transfers', 'التحويلات', 'Transfers'], ['requests', 'مراجعة الطلبات', 'Review Requests']],
    orders: [['fulfillment', 'طلبات التجهيز', 'Fulfillment tasks'], ['all-orders', 'كل الطلبات', 'All orders']],
    reports: [['sales', 'المبيعات', 'Sales'], ['treasury', 'الخزينة', 'Treasury'], ['settlements', 'مستحقّات الفروع', 'Branch Dues']],
    messages: [['support', 'دعم العملاء', 'Customer support']],
  },
  'store-manager': {
    products: [['inventory', 'المخزون', 'Inventory'], ['transfers', 'التحويلات', 'Transfers'], ['requests', 'طلباتي', 'My Requests']],
    reports: [['sales', 'المبيعات', 'Sales'], ['treasury', 'الخزينة', 'Treasury'], ['settlements', 'مستحقّات الأونلاين', 'Online Receivables']],
  },
  'online-manager': {
    products: [['inventory', 'المخزون', 'Inventory'], ['transfers', 'التحويلات', 'Transfers'], ['review-requests', 'مراجعة الطلبات', 'Review Requests'], ['my-requests', 'طلباتي', 'My Requests']],
    'online-orders': [['returns', 'المرتجعات', 'Returns']],
    reports: [['sales', 'المبيعات', 'Sales'], ['treasury', 'الخزينة', 'Treasury'], ['settlements', 'مستحقّات الفروع', 'Branch Dues']],
    messages: [['support', 'دعم العملاء', 'Customer support']],
  },
};

/* Pages that a role has and its side menu does not name. */
const OFF_MENU = {
  'store-manager': [{ id: 'returns', label: 'الإرجاعات والتالف', labelEn: 'Returns & Damaged' }],
};
const FOR_ALL = [
  { id: 'notifications', label: 'الإشعارات', labelEn: 'Notifications' },
  { id: 'profile', label: 'الملف الشخصي', labelEn: 'Profile' },
];

/** Every page a role can open, with the named parts of the pages after them. `items` are the entries of the side menu. */
export function pagesOf(role, items, t) {
  const pages = [...items, ...(OFF_MENU[role] ?? []), ...FOR_ALL].map(({ id, label, labelEn }) => (
    { kind: 'page', id, page: id, title: t(label, labelEn), go: [id] }
  ));
  const parts = pages.flatMap(({ id, title }) => (PARTS[role]?.[id] ?? []).map(([tab, ar, en]) => (
    { kind: 'page', id: `${id}-${tab}`, page: id, title: t(ar, en), note: title, go: [id, { tab }] }
  )));
  return { pages, parts };
}

const STAFF = {
  admin: ['مدير المتاجر', 'Stores Manager'],
  'store-manager': ['مدير متجر', 'Store manager'],
  'online-manager': ['مدير متجر إلكتروني', 'Online manager'],
};

const order = (page, options) => ({
  kind: 'order',
  name: ['الطلبات', 'Orders'],
  matches: matchesSearch,
  near: (row, typed) => holdsWords([row.order_number, contact(row).name], typed),
  // «صندوق مثمن» is first of all one octagonal box, then an order with some box and something octagonal.
  whole: (row, typed) => row.items?.some((item) => holdsWords([item.product_name], typed)),
  open: (row) => [page, { ...options, open: row.id }],
  all: (typed) => [page, { ...options, q: typed }],
  show: (row, { t, typed }) => ({
    title: row.order_number,
    code: true,
    note: contact(row).name,
    // An order found by what is in it says so.
    why: typed && !holdsWords([row.order_number, contact(row).name], typed)
      ? row.items?.find((item) => holdsWords([item.product_name], typed))?.product_name : undefined,
    figure: formatCurrency(merchandiseOrder(row).total),
    end: label(t, stateOf(row)),
  }),
});

const product = (tab) => ({
  kind: 'product',
  name: ['المنتجات', 'Products'],
  matches: matchesProduct,
  near: (row, typed) => holdsWords([row.name, row.name_en, row.qr_code, productCode(row.id)], typed),
  open: (row) => ['products', { tab, product: row.id }],
  all: (typed) => ['products', { tab: 'catalog', q: typed }],
  show: (row, { lang }) => ({
    title: (lang === 'en' && row.name_en) || row.name, image: row.image,
    reference: productCode(row.id), end: formatCurrency(row.price),
  }),
});

const matchesPerson = (row, typed) => holdsWords([row.full_name, row.email], typed) || holdsPhone([row.phone], typed);
const person = (kind, name, only, filters, end) => ({
  kind,
  name,
  only,
  matches: matchesPerson,
  near: matchesPerson,
  // The list narrows to the account, so its details stand beside it, and under it on a phone.
  open: (row) => ['users', { q: row.email, user: row.id }],
  all: (typed) => ['users', { ...filters, q: typed }],
  show: (row, words) => ({ title: row.full_name, reference: row.email, end: end(row, words) }),
});

/* A kind takes its rows from the list `from`, which the app loads for the role. */
const KINDS = {
  admin: [
    { from: 'orders', ...order('orders', { tab: 'all-orders' }) },
    { from: 'products', ...product('warehouse') },
    { from: 'users', ...person('customer', ['العملاء', 'Customers'], (row) => row.role === 'customers', { role: 'customers' }, (row) => row.phone) },
    { from: 'users', ...person('staff', ['فريق العمل', 'Staff'], (row) => row.role !== 'customers', {}, (row, { t }) => t(...(STAFF[row.role] ?? ['', '']))) },
  ],
  'online-manager': [
    { from: 'orders', ...order('online-orders', { tab: 'orders' }) },
    { from: 'products', ...product('inventory') },
  ],
  'store-manager': [
    {
      from: 'tasks',
      kind: 'task',
      name: ['طلبات التجهيز', 'Fulfillment tasks'],
      matches: matchesSearch,
      near: (row, typed) => holdsWords([row.order_number, row.product_name], typed),
      open: (row) => ['order-fulfillment-tasks', { open: row.id }],
      all: (typed) => ['order-fulfillment-tasks', { q: typed }],
      show: (row, { t, lang }) => ({
        title: row.product_name, reference: row.order_number, figure: countWords('piece', row.quantity, lang), end: label(t, stateOf(row)),
      }),
    },
    { from: 'products', ...product('inventory') },
  ],
};

/** The lists a role looks through, each once. */
export const listsOf = (role) => [...new Set((KINDS[role] ?? []).map((kind) => kind.from))];

/** The names of the kinds that wait for some lists: «الطلبات والمنتجات». */
export function namesOf(role, lists, t) {
  const names = (KINDS[role] ?? []).filter((kind) => lists.includes(kind.from)).map((kind) => t(...kind.name));
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(t('، ', ', '))}${t(' و', ' and ')}${names.at(-1)}`;
}

const entry = (kind, row, words) => ({ kind: kind.kind, id: row.id, go: kind.open(row), ...kind.show(row, words) });

/** What stands under an empty field: the records opened last, then the pages of the menu but the one that is open. */
export function startGroups({ role, items, active, lists, recent, t, lang }) {
  const words = { t, lang };
  const opened = recent.flatMap(({ kind: name, id }) => {
    const kind = KINDS[role]?.find((item) => item.kind === name);
    const row = kind && lists[kind.from]?.find((item) => item.id === id);
    return row ? [entry(kind, row, words)] : [];
  });
  return [
    { id: 'recent', name: t('فتحتها مؤخراً', 'Opened lately'), items: opened },
    { id: 'pages', name: t('الصفحات', 'Pages'), items: pagesOf(role, items, t).pages.filter((page) => page.id !== active) },
  ].filter((group) => group.items.length > 0);
}

/**
 * The results of the typed words, a few of each kind. A row whose own name or number holds the words comes before a row
 * that only holds them inside, such as an order with that product, and so do the kinds.
 */
export function foundGroups({ role, items, lists, typed, t, lang }) {
  const words = { t, lang, typed };
  const { pages, parts } = pagesOf(role, items, t);
  const named = [...pages, ...parts].filter((page) => holdsWords([page.title], typed));
  const inside = parts.filter((page) => !named.includes(page) && holdsWords([page.title, page.note], typed));
  const groups = (KINDS[role] ?? []).map((kind) => {
    const rows = (lists[kind.from] ?? []).filter((row) => (!kind.only || kind.only(row)) && kind.matches(row, typed));
    const near = rows.filter((row) => kind.near(row, typed));
    const rest = near.length === rows.length ? [] : rows.filter((row) => !near.includes(row));
    const whole = kind.whole ? rest.filter((row) => kind.whole(row, typed)) : [];
    const sorted = [...near, ...whole, ...rest.filter((row) => !whole.includes(row))];
    // One row over is shown in the place of the line that would lead to it.
    const all = rows.length <= SHOWN + 1;
    const shown = sorted.slice(0, all ? undefined : SHOWN).map((row) => entry(kind, row, words));
    const more = !all
      ? [{ kind: 'all', id: kind.kind, title: t(`عرض النتائج كلها (${formatNum(rows.length)})`, `See all ${formatNum(rows.length)} results`), go: kind.all(typed.trim()) }]
      : [];
    return { id: kind.kind, name: t(...kind.name), items: [...shown, ...more], total: rows.length, near: near.length > 0 };
  });
  return [
    { id: 'pages', name: t('الصفحات', 'Pages'), items: [...named, ...inside].slice(0, SHOWN), total: named.length + inside.length, near: named.length > 0 },
    ...groups,
  ].filter((group) => group.items.length > 0).sort((a, b) => Number(b.near) - Number(a.near));
}

/* The records opened last: their kind and number only, never a name, for one account on this device. */
const RECENT = 5;
const recentKey = ({ role, id }) => `damascene-staff-recent:${role}:${id}`;

export function readRecent(identity, storage) {
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(recentKey(identity)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((item) => typeof item?.kind === 'string' && Number.isInteger(item.id)).slice(0, RECENT) : [];
  } catch {
    return []; // The browser keeps nothing for this site, or this version does not know the value.
  }
}

export function rememberRecent(identity, { kind, id }, storage) {
  const rest = readRecent(identity, storage).filter((item) => item.kind !== kind || item.id !== id);
  try { (storage ?? localStorage).setItem(recentKey(identity), JSON.stringify([{ kind, id }, ...rest].slice(0, RECENT))); } catch { /* The search works without them. */ }
}

export function forgetRecent(identity, storage) {
  try { (storage ?? localStorage).removeItem(recentKey(identity)); } catch { /* Nothing was kept. */ }
}
