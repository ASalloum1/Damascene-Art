import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogFilters, inventoryFilters, requestFilters } from './productFilters.mjs';

const products = [
  { categoryName: 'نحاسيات', locations: [{ key: 1 }, { key: 'warehouse' }] },
  { categoryName: null, locations: [{ key: 2 }] },
];
const none = { q: '', category: '', status: '', price: '', location: '' };

test('the catalog reads its filters from the address', () => {
  const query = { tab: 'catalog', q: 'tray', category: 'نحاسيات', status: 'empty', price: 'high', location: '2' };
  assert.deepEqual(catalogFilters(query, products, { choosesLocation: true }), {
    q: 'tray', category: 'نحاسيات', status: 'empty', price: 'high', location: '2',
  });
  assert.equal(catalogFilters({ category: '__uncategorized__' }, products).category, '__uncategorized__');
  assert.deepEqual(catalogFilters({}, products), none);
});

test('a filter value the catalog does not have counts as no filter', () => {
  assert.deepEqual(catalogFilters({ category: 'خشبيات', status: 'gone', price: '5', location: '9' }, products, { choosesLocation: true }), none);
  assert.equal(catalogFilters({ category: '__uncategorized__' }, products.slice(0, 1)).category, '');
});

test('a role without a filter ignores it in the address', () => {
  assert.equal(catalogFilters({ status: 'hidden' }, products).status, '');
  assert.equal(catalogFilters({ status: 'hidden' }, products, { managesCardStatus: true }).status, 'hidden');
  assert.equal(catalogFilters({ location: '1' }, products).location, '');
});

test('the inventory and the request lists fall back to their first choice', () => {
  assert.deepEqual(inventoryFilters({ q: 'tray', status: 'low' }), { q: 'tray', status: 'low' });
  assert.deepEqual(inventoryFilters({ status: 'hidden' }), { q: '', status: 'all' });
  assert.deepEqual(requestFilters({ type: 'addition', status: 'all' }), { type: 'addition', status: 'all' });
  assert.deepEqual(requestFilters({ type: 'gift', status: 'late' }), { type: 'all', status: 'open' });
  assert.equal(requestFilters({ type: 'restock' }, ['addition', 'modification']).type, 'all');
});
