import assert from 'node:assert/strict';
import test from 'node:test';
import { forgetRecent, foundGroups, listsOf, namesOf, pagesOf, readRecent, rememberRecent, startGroups } from './staffShell/quickSearch.mjs';

const t = (ar) => ar;
const ORDERS = [
  { id: 9, order_number: 'ORD-20261226-0009', customer: 'سامر القدسي', email: 'samer@example.com', amount: 45, status: 'processing', items: [{ product_name: 'صندوق مثمّن', price: 45 }] },
  { id: 8, order_number: 'ORD-20261226-0008', customer: 'لينا صندوق', email: 'lina@example.com', amount: 60, status: 'shipped', shipping: { recipient_phone: '+963 944 310 110' }, items: [{ product_name: 'فازة', price: 60 }] },
];
const PRODUCTS = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, name: `صندوق رقم ${i + 1}`, name_en: `Box ${i + 1}`, price: 20, qr_code: `QR-DA-00${i + 1}` }));
const USERS = [
  { id: 1, full_name: 'سامر القدسي', email: 'samer@example.com', phone: '0944310110', role: 'customers' },
  { id: 2, full_name: 'سامر حداد', email: 'manager@example.com', phone: '', role: 'store-manager' },
];
const admin = { role: 'admin', items: [{ id: 'products', label: 'إدارة المنتجات' }, { id: 'reports', label: 'التقارير والإحصائيات' }], lists: { orders: ORDERS, products: PRODUCTS, users: USERS }, t, lang: 'ar' };
const find = (typed, from = admin) => foundGroups({ ...from, typed });
const ids = (groups) => Object.fromEntries(groups.map((group) => [group.id, group.items.map((item) => item.id)]));

test('a role looks only through its own lists, and only the admin through people', () => {
  assert.deepEqual(listsOf('admin'), ['orders', 'products', 'users']);
  assert.deepEqual(listsOf('online-manager'), ['orders', 'products']);
  assert.deepEqual(listsOf('store-manager'), ['tasks', 'products']);
  const manager = find('سامر', { ...admin, role: 'online-manager' });
  assert.deepEqual(manager.map((group) => group.id), ['order']);
  assert.equal(namesOf('online-manager', ['orders', 'products'], t), 'الطلبات والمنتجات');
});

test('words are found in any order and in either spelling, and a phone with or without the country code', () => {
  assert.deepEqual(ids(find('مثمن صندوق')), { order: [9] });
  assert.deepEqual(ids(find('0944310110')), { customer: [1], order: [8] });
  assert.deepEqual(find('0944310110').map((group) => group.id), ['customer', 'order'], 'the person whose phone it is stands first');
  assert.deepEqual([ids(find('0009')).order, ids(find('#0009')).order], [[9], [9]]);
  assert.deepEqual(find('لا شيء كهذا'), []);
});

test('a kind whose own names hold the words comes before one that only holds them inside', () => {
  const groups = find('صندوق');
  assert.deepEqual(groups.map((group) => group.id), ['order', 'product']);
  assert.deepEqual(ids(groups).order, [8, 9], 'the customer of that name before the order with that product');
  assert.equal(groups[0].items[1].why, 'صندوق مثمّن');
  assert.deepEqual(find('مثمن')[0].items[0].why, 'صندوق مثمّن');
});

test('an order with one product of both words comes before one where two products share them', () => {
  const shared = { ...ORDERS[1], id: 10, customer: 'هدى', items: [{ product_name: 'صندوق خشب' }, { product_name: 'مرآة مثمنة' }] };
  assert.deepEqual(ids(find('صندوق مثمن', { ...admin, lists: { orders: [shared, ORDERS[0]] } })).order, [9, 10]);
});

test('a kind shows five rows and then the way to all of them, with their true number', () => {
  const [, products] = find('صندوق');
  assert.equal(products.items.length, 6);
  assert.deepEqual(products.items.at(-1), { kind: 'all', id: 'product', title: 'عرض النتائج كلها (7)', go: ['products', { tab: 'catalog', q: 'صندوق' }] });
  assert.equal(products.total, 7);
  const [six] = find('صندوق رقم', { ...admin, lists: { products: PRODUCTS.slice(1) } });
  assert.deepEqual(six.items.map((item) => item.kind), Array(6).fill('product'), 'the sixth row takes the place of the line');
});

test('a result opens the very record in the page of the role', () => {
  const goes = (role, typed, lists = admin.lists) => find(typed, { ...admin, role, lists }).flatMap((group) => group.items).map((item) => item.go);
  assert.deepEqual(goes('admin', '0009'), [['orders', { tab: 'all-orders', open: 9 }]]);
  assert.deepEqual(goes('online-manager', '0009'), [['online-orders', { tab: 'orders', open: 9 }]]);
  assert.deepEqual(goes('admin', 'DA-003'), [['products', { tab: 'warehouse', product: 3 }]]);
  assert.deepEqual(goes('store-manager', 'فازة', { tasks: [{ id: 42, order_number: 'ORD-1', product_name: 'فازة', quantity: 2, status: 'reserved' }], products: [] }),
    [['order-fulfillment-tasks', { open: 42 }]]);
  assert.deepEqual(goes('admin', 'manager@example.com'), [['users', { q: 'manager@example.com', user: 2 }]]);
});

test('a part of a page is found by its own name, and by the name of its page after it', () => {
  assert.deepEqual(find('التحويلات')[0].items[0], { kind: 'page', id: 'products-transfers', page: 'products', title: 'التحويلات', note: 'إدارة المنتجات', go: ['products', { tab: 'transfers' }] });
  assert.deepEqual(find('التقارير')[0].items.map((item) => item.id), ['reports', 'reports-sales', 'reports-treasury', 'reports-settlements']);
  assert.ok(pagesOf('store-manager', [], t).pages.some((page) => page.id === 'returns'));
});

test('an empty field shows the records opened last, then the other pages; a record that is gone is left out', () => {
  const groups = startGroups({ ...admin, active: 'products', recent: [{ kind: 'customer', id: 1 }, { kind: 'order', id: 404 }, { kind: 'order', id: 8 }] });
  assert.deepEqual(groups.map((group) => group.id), ['recent', 'pages']);
  assert.deepEqual(groups[0].items.map((item) => [item.kind, item.id]), [['customer', 1], ['order', 8]]);
  assert.deepEqual(groups[1].items.map((item) => item.id), ['reports', 'notifications', 'profile'], 'every page but the open one');
});

test('what was opened last stays on the device as kinds and numbers, five of them, for one account, until it signs out', () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
  const me = { role: 'admin', id: 7 };
  for (const id of [1, 2, 3, 4, 5, 6, 3]) rememberRecent(me, { kind: 'order', id, title: 'سامر' }, storage);
  assert.deepEqual(readRecent(me, storage).map((item) => item.id), [3, 6, 5, 4, 2]);
  assert.doesNotMatch([...values.values()].join(), /سامر|title/);
  assert.deepEqual(readRecent({ role: 'admin', id: 8 }, storage), []);
  forgetRecent(me, storage);
  assert.equal(values.size, 0);
  values.set('damascene-staff-recent:admin:7', '{broken');
  assert.deepEqual(readRecent(me, storage), []);
  assert.doesNotThrow(() => { rememberRecent(me, { kind: 'order', id: 1 }, { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }); });
});
