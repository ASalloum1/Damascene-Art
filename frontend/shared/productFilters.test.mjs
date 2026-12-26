import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { cardState, catalogFilters, catalogList, inventoryFilters, inventoryList, requestFilters } from './productFilters.mjs';
import { openRestocks } from './openRestock.mjs';
import { LOW_STOCK, stockLevel } from './stockLevel.mjs';

const products = [
  { categoryName: 'نحاسيات', locations: [{ key: 1 }, { key: 'warehouse' }] },
  { categoryName: null, locations: [{ key: 2 }] },
];
const none = { q: '', category: '', status: '', price: '', location: '' };

test('the catalog reads its filters from the address', () => {
  const query = { tab: 'catalog', q: 'tray', category: 'نحاسيات', status: 'empty', price: 'high', location: '2' };
  assert.deepEqual(catalogFilters(query, products, { publishes: true }), {
    q: 'tray', category: 'نحاسيات', status: 'empty', price: 'high', location: '2',
  });
  assert.equal(catalogFilters({ category: '__uncategorized__' }, products).category, '__uncategorized__');
  assert.deepEqual(catalogFilters({}, products), none);
});

test('a filter value the catalog does not have counts as no filter', () => {
  assert.deepEqual(catalogFilters({ category: 'خشبيات', status: 'gone', price: '5', location: '9' }, products, { publishes: true }), none);
  assert.equal(catalogFilters({ category: '__uncategorized__' }, products.slice(0, 1)).category, '');
});

test('a role without a filter ignores it in the address', () => {
  assert.equal(catalogFilters({ status: 'offline' }, products).status, '');
  assert.equal(catalogFilters({ status: 'offline' }, products, { publishes: true }).status, 'offline');
  assert.equal(catalogFilters({ location: '1' }, products).location, '');
});

test('the inventory and the request lists fall back to their first choice', () => {
  assert.deepEqual(inventoryFilters({ q: 'tray', status: 'low' }), { q: 'tray', status: 'low' });
  assert.deepEqual(inventoryFilters({ status: 'hidden' }), { q: '', status: 'all' });
  assert.deepEqual(requestFilters({ type: 'addition', status: 'all' }), { type: 'addition', status: 'all' });
  assert.deepEqual(requestFilters({ type: 'gift', status: 'late' }), { type: 'all', status: 'open' });
  assert.equal(requestFilters({ type: 'restock' }, ['addition', 'modification']).type, 'all');
});

const card = (id, stock, more = {}) => ({ id, name: `Tray ${id}`, price: 100, stock, status: 'active', categoryName: null, locations: [], ...more });

test('low stock is the number the bell uses', () => {
  const service = readFileSync(new URL('../../backend/app/Services/shared/NotificationService.php', import.meta.url), 'utf8');
  assert.equal(Number(/const LOW_STOCK = (\d+);/.exec(service)[1]), LOW_STOCK);
  assert.deepEqual([0, 1, LOW_STOCK, LOW_STOCK + 1].map(stockLevel), ['empty', 'low', 'low', 'ok']);
});

test('a hidden product never reads as active', () => {
  assert.equal(cardState(card(1, 9), 9), 'active');
  assert.equal(cardState(card(1, 9, { onlineVisible: true }), 9), 'active');
  assert.equal(cardState(card(1, 9, { status: 'hidden' }), 9), 'hidden');
  assert.equal(cardState(card(1, 0, { status: 'hidden' }), 0), 'hidden');
  assert.equal(cardState(card(1, 9, { onlineVisible: false }), 9), 'offline');
  assert.equal(cardState(card(1, 2, { onlineVisible: false }), 2), 'low');
  assert.equal(cardState(card(1, 0), 0), 'empty');
});

test('the status filter of the catalog', () => {
  const cards = [card(1, 9), card(2, 2), card(3, 0), card(4, 9, { status: 'hidden' }), card(5, 0, { status: 'hidden' }), card(6, 9, { onlineVisible: false })];
  const under = (status) => catalogList(cards, { ...none, status }).map((product) => product.id);
  assert.deepEqual(under(''), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(under('active'), [1, 2]);
  assert.deepEqual(under('low'), [2]);
  assert.deepEqual(under('empty'), [3]);
  assert.deepEqual(under('hidden'), [4, 5]);
  assert.deepEqual(under('offline'), [6]);
});

test('the catalog reads the stock of the chosen location, and keeps its empty row', () => {
  const cards = [
    card(1, 9, { locations: [{ key: 7, quantity: 0, stocked: true }, { key: 8, quantity: 9, stocked: true }] }),
    card(2, 9, { locations: [{ key: 7, quantity: 0, stocked: false }, { key: 8, quantity: 9, stocked: true }] }),
  ];
  assert.deepEqual(catalogList(cards, { ...none, location: '7' }).map((product) => product.id), [1]);
  assert.deepEqual(catalogList(cards, { ...none, location: '7', status: 'empty' }).map((product) => product.id), [1]);
});

test('the stock list starts with the newest card and counts its filters', () => {
  const cards = [card(1, 9), card(2, 2), card(3, 0)];
  assert.deepEqual(inventoryList(cards, { q: '', status: 'all' }).listed.map((product) => product.id), [3, 2, 1]);
  assert.deepEqual(inventoryList(cards, { q: 'tray 2', status: 'low' }), { listed: [cards[1]], counts: { all: 3, low: 1, empty: 1 } });
  assert.deepEqual(inventoryList(cards, { q: 'qr-da-001', status: 'all' }).listed, [cards[0]]);
});

test('an open request for more is found by its product', () => {
  const shop = { id: 7, name: 'Downtown' };
  const line = (status, more) => ({ product: { id: 1 }, store: shop, status, quantity: 6, received_quantity: 0, closed_quantity: null, ...more });
  const open = openRestocks([
    { type: 'restock', lines: [line('partially_fulfilled', { received_quantity: 2 }), line('closed'), line('pending', { product: { id: 2 }, quantity: null })] },
    { type: 'addition', status: 'pending', store: shop, product: { id: 1 }, quantity: 3 },
    { type: 'addition', status: 'approved', store: shop, product: { id: 3 }, quantity: 3 },
    { type: 'addition', status: 'pending', store: shop, product: null, quantity: 3 },
    { type: 'modification', status: 'pending', store: shop, product: { id: 4 }, quantity: null },
  ]);
  assert.deepEqual([...open], [
    [1, [{ store: 'Downtown', quantity: 4 }, { store: 'Downtown', quantity: 3 }]],
    [2, [{ store: 'Downtown', quantity: null }]],
  ]);
  assert.equal(openRestocks(undefined).size, 0);
});
