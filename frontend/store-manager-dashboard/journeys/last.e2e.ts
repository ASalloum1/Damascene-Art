import assert from 'node:assert/strict';
import { capturedEmails } from '../../tests/support/capturedEmails.mjs';
import { journey } from './shop.js';

journey('A till sale wins the last available piece while the customer is reviewing checkout', async ({ login, db, check }) => {
  const customer = await login('customer');
  const till = await login('manager');
  const item = db.prepare(`SELECT p.id, p.name, p.new_price AS price, b.store_id AS branch
    FROM products p JOIN store_stock_balances b ON p.id=b.product_id
    JOIN stores s ON s.id=b.store_id
    WHERE p.name=? AND s.name=?`).get('صندوق طاولة زهر مطعّم بالصدف', 'فرع الحميدية') as
    { id: number, name: string, branch: number, price: number };
  const stock = () => db.prepare('SELECT quantity-reserved_quantity AS available FROM store_stock_balances WHERE product_id=? AND store_id=?')
    .get(item.id, item.branch)!.available;
  const sales = () => Number(db.prepare('SELECT COUNT(*) AS n FROM in_store_sales').get()!.n);
  const orders = () => db.prepare('SELECT COUNT(*) AS n FROM carts WHERE placed_at IS NOT NULL').get()!.n;
  const cash = () => Number(db.prepare('SELECT SUM(round(signed_amount * 100)) AS cents FROM treasury_movements WHERE store_id=?')
    .get(item.branch)!.cents);
  const before = { sales: sales(), orders: orders(), cash: cash() };
  assert.equal(stock(), 1);
  await customer.goto('/products/' + item.id);
  await customer.getByRole('button', { name: 'أضف إلى السلة', exact: true }).click();
  await customer.getByText(/^صار في سلتك/).waitFor();
  await customer.goto('/cart');
  await customer.getByRole('link', { name: 'إتمام الطلب', exact: true }).click();
  const confirm = customer.getByRole('button', { name: 'تأكيد الطلب', exact: true });
  await customer.getByRole('button', { name: 'أوصلوه إلى هذا العنوان' }).click();
  await confirm.waitFor();
  await check(customer, 'checkout');
  assert.equal(stock(), 1);

  await till.goto('/store/pos');
  await till.getByLabel('البحث عن منتج بالاسم').fill(item.name);
  await till.getByRole('list', { name: 'نتائج البحث عن المنتجات' })
    .getByRole('button', { name: 'إضافة ' + item.name, exact: true }).click();
  await till.getByRole('button', { name: 'مراجعة الفاتورة' }).click();
  const accept = till.getByRole('dialog').getByRole('button', { name: 'تثبيت البيع' });
  await accept.click();
  const receipt = till.getByRole('article', { name: 'فاتورة البيع المؤكد' });
  await receipt.getByText(item.name, { exact: true }).waitFor();
  const invoice = (await receipt.innerText()).match(/POS-\d+/)?.[0];
  assert.ok(invoice);
  assert.ok((await receipt.innerText()).includes('$' + item.price));
  const sale = db.prepare('SELECT store_id, total FROM in_store_sales WHERE id=?').get(Number(invoice.slice(4)));
  assert.deepEqual({ ...sale }, { store_id: item.branch, total: item.price });
  await check(till, 'sale');

  const [refusal] = await Promise.all([customer.waitForResponse('**/api/customers/checkout'), confirm.click()]);
  assert.equal(refusal.status(), 409);
  assert.doesNotMatch(await refusal.text(), /"(available_quantity|requested_quantity|amount)":/);
  const alert = customer.getByRole('alert').filter({ hasText: item.name });
  await alert.waitFor();
  assert.match(await alert.innerText(), /غير متوفر/);
  await check(customer, 'refusal');
  assert.equal(stock(), 0);
  assert.equal(orders(), before.orders);
  assert.deepEqual(db.prepare(`SELECT store_id FROM store_stock_balances
    WHERE product_id=? AND (reserved_quantity < 0 OR quantity < reserved_quantity)`).all(item.id), []);
  await customer.goto('/cart');
  await customer.getByText(/هذا المنتج غير متوفر حالياً/).scrollIntoViewIfNeeded();
  await check(customer, 'cart-after-sale');
  await customer.getByRole('button', { name: 'أزل ' + item.name }).click();
  await customer.getByText('سلتك فارغة.', { exact: true }).waitFor();
  await till.goto('/store/daily-log?section=sales');
  await till.getByRole('row').filter({ hasText: invoice }).getByText('$' + item.price, { exact: true }).first().waitFor();
  await check(till, 'daily-sale');
  assert.equal(stock(), 0);
  assert.equal(sales(), before.sales + 1);
  assert.equal(cash() - before.cash, item.price * 100);
  assert.equal(orders(), before.orders);
  assert.deepEqual(capturedEmails(), []);
});
