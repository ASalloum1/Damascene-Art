import test from 'node:test';
import assert from 'node:assert/strict';
import { matchingSales, readNumber } from '../src/utils/returnNumber.mjs';

test('a number is read the way staff type it', () => {
  for (const typed of ['27', 'pos-27', 'POS27', ' POS-000027 ']) assert.deepEqual(readNumber(typed), { sale: 'POS-000027' });
  assert.deepEqual(readNumber('POS-1234567'), { sale: 'POS-1234567' });
  assert.deepEqual(readNumber('ORD-20261226-12345'), { order: 'ORD-20261226-12345' });
  for (const typed of ['ORD-20261226-0011', '20261226-0011', '202612260011', 'ord202612260011']) {
    assert.deepEqual(readNumber(typed), { order: 'ORD-20261226-0011' });
  }
});

test('a sale number of twelve digits keeps its letters and is never read as an order', () => {
  assert.deepEqual(readNumber('POS-202612260011'), { sale: 'POS-202612260011' });
});

test('a broken invoice number is told apart from a product name', () => {
  for (const typed of ['POS-', 'POS', 'pos-12x']) assert.deepEqual(readNumber(typed), { broken: true });
  for (const typed of ['', 'صندوق', 'Mosaic Mirror', 'Poster']) assert.equal(readNumber(typed), null);
  assert.deepEqual(readNumber('ORD-1'), { order: 'ORD-1' });
});

test('recent sales are found by number and by what was sold', () => {
  const sales = [
    { sale_number: 'POS-000027', items: [{ product_name: 'صندوق موزاييك' }, { product_name: 'Mosaic Mirror' }] },
    { sale_number: 'POS-000127', items: [{ product_name: 'علبة مجوهرات' }] },
  ];
  const found = (typed) => matchingSales(sales, typed).map((sale) => sale.sale_number);
  assert.deepEqual(found(''), ['POS-000027', 'POS-000127']);
  assert.deepEqual(found('pos-27'), ['POS-000027']);
  assert.deepEqual(found('27'), ['POS-000027', 'POS-000127']);
  assert.deepEqual(found('mirror'), ['POS-000027']);
  assert.deepEqual(found('مجوهرات'), ['POS-000127']);
  assert.deepEqual(found('سجادة'), []);
});
