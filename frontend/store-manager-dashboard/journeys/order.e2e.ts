import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { formatCurrency } from '../../shared/staffCurrency.mjs';
import { capturedEmails, waitForEmail } from '../../tests/support/capturedEmails.mjs';
import { journey } from './shop.js';

// The demo's three $20 keychains share GIFT15 equally. Only two come back, so the
// branch pays $30. Of the $30 sent to cover that, $23 arrives and $7 remains owed.
const product = 'بورتيكليه ياسمينة وحرف';
const supplier = 'فرع الصالحية';
const receiver = 'فرع الحميدية';
const webStore = 'المتجر الإلكتروني';
const customerEmail = 'customer1@example.com';

// The shop already has a year of visits and payments. Work in cents, including for
// deposits still on the road and shortages left open by the demo.
function openingDues(db: DatabaseSync, branch: number) {
  const accrued = db.prepare(`SELECT coalesce(sum(round(actual_paid * 100)), 0) AS cents
    FROM customer_return_visits WHERE store_id = ? AND status = 'confirmed'`).get(branch)!;
  const opening = { paid: Number(accrued.cents), received: 0, transit: 0, short: 0 };
  const payments = db.prepare(`SELECT round(s.sent_amount * 100) AS sent,
      sum(CASE WHEN e.event_type = 'receipt' THEN round(e.amount * 100) END) AS counted,
      coalesce(sum(round(e.amount * 100)), 0) AS settled
    FROM branch_settlements s LEFT JOIN branch_settlement_events e ON s.id = e.branch_settlement_id
    WHERE s.branch_store_id = ? GROUP BY s.id`);
  for (const payment of payments.all(branch)) {
    opening.received += Number(payment.counted);
    opening[payment.counted === null ? 'transit' : 'short'] += Number(payment.sent) - Number(payment.settled);
  }
  return opening;
}

async function assertDues(page: Page, amounts: ReturnType<typeof openingDues>, branch = false) {
  const { paid, received, transit, short } = amounts;
  const owed = paid - received - transit;
  const cells = page.getByRole('region', { name: 'أرصدة الفروع' })
    .getByRole('row').filter({ hasText: receiver }).getByRole('cell');
  await cells.first().waitFor();
  const expected = [paid, owed, ...(branch ? [] : [owed - short]), short, transit, received];
  assert.deepEqual((await cells.allTextContents()).map(text => text.replace(/[\u2066-\u2069]/g, '')),
    expected.map(cents => formatCurrency(cents / 100)), 'Paid, owed, available to send (staff only), short, in transit and received');
}

async function openNotice(page: Page, reference: string, title: string) {
  await page.getByRole('button', { name: /^الإشعارات/ }).click();
  const notices = page.getByRole('dialog', { name: 'لوحة الإشعارات' });
  await notices.getByRole('button').filter({ hasText: title + ' ' + reference }).click();
  const dialog = page.getByRole('dialog', { name: reference });
  await dialog.waitFor();
  return dialog;
}

async function findReturn(page: Page, number: string) {
  await page.goto('/store/returns');
  const field = page.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await field.fill(number);
  await field.press('Enter');
  return page.getByRole('region', { name: 'منتجات الطلب ' + number });
}

journey('A coupon order goes from one branch to another for a return, then a short settlement', async ({ login, db, check, url }) => {
  const customer = await login('customer');
  const site = (name: string) => Number(db.prepare('SELECT id FROM stores WHERE name = ?').get(name)!.id);
  const from = site(supplier), to = site(receiver), web = site(webStore);
  const item = db.prepare('SELECT id, new_price FROM products WHERE name = ?').get(product)!;
  assert.equal(item.new_price, 20);
  const stock = (id: number) => Number(db.prepare('SELECT quantity FROM store_stock_balances WHERE store_id = ? AND product_id = ?').get(id, item.id)!.quantity);
  const before = { source: stock(from), branch: stock(to) };
  const opening = openingDues(db, to);
  const cash = (id: number) => Number(db.prepare('SELECT sum(round(signed_amount * 100)) AS cents FROM treasury_movements WHERE store_id = ?').get(id)!.cents);
  const start = { branch: cash(to), online: cash(web), source: cash(from) };
  function cashChange(branchCents: number, onlineCents: number) {
    assert.deepEqual([cash(to), cash(web), cash(from)], [start.branch + branchCents, start.online + onlineCents, start.source]);
  }

  await customer.goto(`/products/${item.id}`);
  const shop = customer.getByRole('main');
  const more = shop.getByRole('button', { name: 'أكثر', exact: true });
  await more.click();
  await more.click();
  await shop.getByRole('button', { name: 'أضف إلى السلة' }).click();
  await shop.getByRole('link', { name: 'افتح السلة' }).click();
  await shop.getByLabel('كوبون الخصم').fill('GIFT15');
  await shop.getByRole('button', { name: 'تطبيق' }).click();
  await shop.getByRole('button', { name: 'أزل الكوبون GIFT15' }).waitFor();
  await customer.reload();
  await shop.getByRole('button', { name: 'أزل الكوبون GIFT15' }).waitFor();
  await shop.getByRole('link', { name: 'إتمام الطلب', exact: true }).click();
  await shop.getByRole('button', { name: 'أوصلوه إلى هذا العنوان' }).click();
  await shop.getByRole('heading', { name: 'راجع طلبك وأكّده' }).waitFor();
  const bill = shop.getByRole('complementary', { name: 'الحساب' });
  assert.match(await bill.innerText(), /\$60\s*الخصم\s*−\$15\s*المجموع\s*\$45\b/);
  assert.equal(stock(from), before.source);
  await check(customer, 'order-checkout');
  await bill.getByRole('button', { name: 'تأكيد الطلب', exact: true }).click();
  const thanks = shop.getByRole('status').filter({ hasText: 'تم تأكيد طلبك' });
  const number = (await thanks.getByText(/^ORD-\d{8}-\d+$/).innerText()).trim();
  const order = db.prepare('SELECT id, coupon_name, total_price_before_coupon, total_price_after_coupon FROM carts WHERE order_number = ?').get(number)!;
  assert.deepEqual([order.coupon_name, order.total_price_before_coupon, order.total_price_after_coupon], ['GIFT15', 60, 45]);
  const line = db.prepare('SELECT id, product_id, count, product_snapshot FROM product_carts WHERE cart_id = ?').get(order.id)!;
  assert.deepEqual([line.product_id, line.count], [item.id, 3]);
  assert.deepEqual(JSON.parse(String(line.product_snapshot)).refundable_unit_prices.map(Number), [15, 15, 15]);
  const allocation = () => db.prepare('SELECT store_id, quantity, fulfillment_status FROM order_item_allocations WHERE product_cart_id = ?').get(line.id)!;
  assert.deepEqual({ ...allocation() }, { store_id: from, quantity: 3, fulfillment_status: 'reserved' });
  assert.equal(stock(from), before.source - 3);
  const invoice = await waitForEmail({ to: customerEmail, subject: 'فاتورة طلبك ' + number });
  for (const fact of [product, 'GIFT15', '$60<', '−$15<', '$45<', 'الدفع عند الاستلام']) assert.ok(invoice.html.includes(fact), fact);
  const orderUrl = new URL('/orders/' + order.id, url).href;
  assert.ok(invoice.links.includes(orderUrl));

  const source = await login('manager2');
  await source.goto('/store/fulfillment-tasks');
  await source.getByRole('navigation', { name: 'قائمة الطلبات' }).getByRole('button').filter({ hasText: number }).click();
  const task = source.getByRole('article').filter({ hasText: number });
  await task.getByText(product, { exact: true }).first().waitFor();
  await task.getByRole('button', { name: 'تأكيد التسليم للنقل' }).click();
  await task.getByText('بانتظار تأكيد استلام الأونلاين').waitFor();
  assert.equal(allocation().fulfillment_status, 'in_transit');
  await check(source, 'order-handoff');
  const online = await login('online');
  await online.goto('/store/orders?tab=orders&open=' + order.id);
  const details = online.getByRole('article', { name: 'تفاصيل الطلب ' + number });
  await details.getByRole('region', { name: product + ' من ' + supplier }).getByRole('button', { name: 'تأكيد استلام 3 قطع' }).click();
  await details.getByRole('status').filter({ hasText: 'القطع المستلمة بعد العدّ 3 / 3' }).waitFor();
  assert.equal(allocation().fulfillment_status, 'received');
  assert.match(await details.innerText(), /الإجمالي\s*\$45\b/);
  await details.getByRole('button', { name: 'شحن الطلب' }).click();
  const dispatch = online.getByRole('dialog', { name: 'شحن الطلب ' + number });
  await dispatch.getByLabel('سعر الشحن المتفق عليه بالدولار').fill('2.50');
  await dispatch.getByRole('button', { name: 'تأكيد تسليم الطرد لشركة الشحن' }).click();
  await details.getByRole('button', { name: 'تم التسليم' }).waitFor();
  assert.equal(db.prepare('SELECT agreed_shipping_price FROM shippings WHERE cart_id = ?').get(order.id)!.agreed_shipping_price, 2.5);
  await customer.goto(orderUrl);
  const receipt = shop.getByRole('region', { name: 'إيصال الطلب' });
  assert.match(await receipt.innerText(), /الإجمالي\s*\$45\s*الشحن \(للمندوب\)\s*\$2\.50\s*المبلغ الكلي\s*\$47\.50/);
  await check(customer, 'order-shipped');
  await details.getByRole('button', { name: 'تم التسليم' }).click();
  await online.getByRole('dialog', { name: 'تم التسليم ' + number }).getByRole('button', { name: 'تأكيد التسليم' }).click();
  await details.getByRole('status').filter({ hasText: 'تم التسليم ·' }).waitFor();
  assert.equal(db.prepare('SELECT status FROM carts WHERE id = ?').get(order.id)!.status, 'completed');
  const rating = await waitForEmail({ to: customerEmail, subject: 'كيف كان تعاملك معنا في طلبك رقم ' + number });
  assert.ok(rating.links.includes(orderUrl + '?rate=store'));
  assert.equal(capturedEmails().filter(email => email.subject.includes(number)).length, 2);
  await check(online, 'order-delivered');

  // Both branches inspect the first piece before either pays. A stale draft must
  // be refused by the server even though its Pay button is still on the screen.
  const first = 'قبول: سليمة إلى المخزون ' + product + '، القطعة 1';
  const other = await findReturn(source, number);
  await other.getByRole('button', { name: first }).click();
  await other.getByRole('button', { name: 'تأكيد القرار' }).click();
  const duplicate = source.getByRole('dialog', { name: 'ردّ المبلغ' }).getByRole('button', { name: 'ردّ $15 للعميل' });
  await duplicate.waitFor();
  const branch = await login('manager');
  const pieces = await findReturn(branch, number);
  await pieces.getByRole('button', { name: first }).click();
  await pieces.getByRole('button', { name: 'قبول: تالفة إلى التالف ' + product + '، القطعة 2' }).click();
  await pieces.getByRole('button', { name: 'إحضار لاحقاً ' + product + '، القطعة 3' }).click();
  await pieces.getByRole('button', { name: 'تأكيد القرار' }).click();
  const refund = branch.getByRole('dialog', { name: 'ردّ المبلغ' });
  await refund.getByText('قطعة واحدة موعودة خارج الفاتورة.').waitFor();
  assert.deepEqual((await refund.getByRole('listitem').allInnerTexts()).map(text => text.match(/\$[\d.]+/)?.[0]), ['$15', '$15']);
  cashChange(0, 0);
  assert.equal(stock(to), before.branch);
  await check(branch, 'order-return-draft');
  await refund.getByRole('button', { name: 'ردّ $30 للعميل' }).click();
  await refund.getByText('تم تسليم المبلغ وتسجيل الاستلام في المخزون.').waitFor();
  const visit = db.prepare(`SELECT id, store_id, actual_paid FROM customer_return_visits
    WHERE cart_id = ? AND status = 'confirmed'`).get(order.id)!;
  assert.deepEqual([visit.store_id, visit.actual_paid], [to, 30]);
  const accepted = db.prepare(`SELECT unit_ordinal, decision, refundable_amount, store_id FROM customer_return_unit_acceptances
    WHERE product_cart_id = ? ORDER BY unit_ordinal`);
  assert.deepEqual(accepted.all(line.id).map(row => Object.values(row)), [[1, 'accepted_sellable', 15, to], [2, 'accepted_damaged', 15, to]]);
  const promise = db.prepare(`SELECT unit_ordinal, gross_unit_amount, promise_resolution FROM customer_return_visit_items
    WHERE customer_return_visit_id = ? AND decision = 'promised'`).get(visit.id)!;
  assert.deepEqual({ ...promise }, { unit_ordinal: 3, gross_unit_amount: 20, promise_resolution: null });
  const damage = db.prepare(`SELECT current_store_id, status, unit_amount FROM damaged_inventory_units WHERE product_cart_id = ?`);
  assert.deepEqual(damage.all(line.id).map(row => Object.values(row)), [[to, 'damaged', 20]]);
  cashChange(-3000, 0);
  await refund.press('Escape');
  const [refused] = await Promise.all([source.waitForResponse('**/return-visits/*/confirm'), duplicate.click()]);
  assert.equal(refused.status(), 409);
  await source.getByText(/^تغيّرت الفاتورة أو لا يكفي رصيد الخزينة/).waitFor();
  assert.equal(accepted.all(line.id).length, 2);
  assert.deepEqual([stock(from), stock(to)], [before.source - 3, before.branch + 1]);
  cashChange(-3000, 0);
  await check(source, 'order-duplicate-refused');
  await customer.reload();
  await receipt.getByText('أُرجع منها 2').waitFor();
  await check(customer, 'order-returned');
  const reopened = await findReturn(branch, number);
  await reopened.getByText('قطعة موعودة').waitFor();
  assert.equal(await reopened.getByText('تم استلامها', { exact: true }).count(), 2);
  assert.equal(await reopened.getByRole('button', { name: /^قبول: سليمة/ }).count(), 1);
  await branch.goto('/store/daily-log');
  const log = branch.getByRole('main');
  await log.getByRole('searchbox').fill(number);
  const entry = log.getByRole('table', { name: 'البيع والمرتجعات' }).getByRole('row').filter({ hasText: 'RET-' + visit.id });
  assert.match(await entry.innerText(), /مرتجع أونلاين[\s\S]*−\$30\b/);
  await check(branch, 'order-return-log');
  await online.goto('/store/daily-log');
  await online.getByRole('main').getByRole('searchbox').fill(number);
  const sale = online.getByRole('table', { name: 'البيع والمرتجعات' }).getByRole('row').filter({ hasText: number });
  assert.match(await sale.innerText(), /\$45\b/);
  await check(online, 'order-sale-log');

  // The accrued $30 is not an online cash expense until the manager actually sends it.
  const accrued = { ...opening, paid: opening.paid + 3000 };
  await online.goto('/store/reports?tab=settlements');
  await assertDues(online, accrued);
  const payment = online.getByRole('region', { name: 'دفعة جديدة' });
  await payment.getByLabel('إلى الفرع').selectOption({ value: String(to) });
  await payment.getByLabel('مبلغ الدفعة إلى ' + receiver).fill('30');
  const [sent] = await Promise.all([
    online.waitForResponse(response => response.url().endsWith('/online-manager/settlements') && response.request().method() === 'POST'),
    payment.getByRole('button', { name: 'إرسال الدفعة' }).click(),
  ]);
  assert.equal(sent.status(), 201);
  const { id, reference } = (await sent.json()).data.settlement;
  assert.equal(db.prepare('SELECT sent_amount FROM branch_settlements WHERE id = ? AND branch_store_id = ? AND online_store_id = ?').get(id, to, web)!.sent_amount, 30);
  await online.getByRole('button').filter({ hasText: reference }).waitFor();
  await assertDues(online, { ...accrued, transit: opening.transit + 3000 });
  cashChange(-3000, -3000);
  await check(online, 'order-settlement-sent');
  // Leave the sender on this tab. The receipt notice must open the new figures
  // even when the previous settlement list is still on screen.
  const admin = await login('admin');
  const count = await openNotice(branch, reference, 'دفعة تسوية بالطريق');
  await count.getByLabel('المبلغ الذي عددته واستلمته الآن').fill('23');
  await count.getByRole('button', { name: 'تأكيد الاستلام' }).click();
  await count.waitFor({ state: 'hidden' });
  const events = db.prepare(`SELECT event_type, amount, reason FROM branch_settlement_events
    WHERE branch_settlement_id = ? ORDER BY id`);
  assert.deepEqual(events.all(id).map(row => Object.values(row)), [['receipt', 23, null]]);
  cashChange(-700, -3000);
  const final = { ...accrued, received: opening.received + 2300 };
  await branch.reload();
  await assertDues(branch, { ...final, short: opening.short + 700 }, true);
  const notices = db.prepare('SELECT audience, store_id FROM system_notifications WHERE title LIKE ? ORDER BY id');
  assert.deepEqual(notices.all('% ' + reference).map(row => Object.values(row)), [['store-manager', to], ['online-manager', null], ['admin', null]]);
  const received = await openNotice(online, reference, 'استلام دفعة تسوية');
  await received.getByText('نقص قيد المتابعة', { exact: true }).waitFor();
  await check(online, 'order-receipt-notice');
  const shortage = await openNotice(admin, reference, 'نقص في دفعة تسوية');
  for (const detail of [received, shortage]) {
    const values = await detail.locator('dl').first().getByRole('definition').allTextContents();
    assert.deepEqual(values.map(text => text.trim().replace(/[\u2066-\u2069]/g, '')), ['$30', '$23', '$0', '$7']);
  }
  const reason = 'راجعنا الدفعة مع الفرع ولن يصل الباقي.';
  await shortage.getByLabel('نقص لن يصل').fill('7');
  await shortage.getByLabel('سبب الحسم الموثّق').fill(reason);
  await check(admin, 'order-shortfall');
  await shortage.getByRole('button', { name: 'تحرير النقص' }).click();
  await shortage.waitFor({ state: 'hidden' });
  assert.deepEqual(events.all(id).map(row => Object.values(row)), [['receipt', 23, null], ['shortfall_release', 7, reason]]);
  cashChange(-700, -3000);

  // Reopen the reports after resolution. The missing amount is available to send
  // again, and releasing it did not produce another deposit in either treasury.
  for (const [page, role] of [[online, 'online'], [branch, 'branch'], [admin, 'admin']] as const) {
    const reports = role === 'admin' ? '/admin/reports' : '/store/reports';
    await page.goto(reports + '?tab=settlements');
    await assertDues(page, final, role === 'branch');
    await check(page, 'order-dues-' + role);
    await page.getByRole('tab', { name: 'الخزينة', exact: true }).click();
    if (role === 'admin') {
      for (const name of [receiver, webStore]) {
        const till = page.getByRole('region', { name: 'خزينة ' + name, exact: true });
        assert.equal(await till.locator('strong').first().innerText(), formatCurrency(cash(site(name)) / 100));
      }
    } else {
      const balance = page.locator('dl > div').filter({ has: page.getByRole('term').filter({ hasText: 'الرصيد المحسوب' }) }).getByRole('definition');
      assert.equal(await balance.innerText(), formatCurrency(cash(page === branch ? to : web) / 100));
    }
    await check(page, 'order-treasury-' + role);
  }

  // A failed refresh must neither offer old figures nor lose an unsent payment.
  await online.goto('/store/reports?tab=settlements');
  await payment.getByLabel('إلى الفرع').selectOption({ value: String(to) });
  const draft = payment.getByLabel('مبلغ الدفعة إلى ' + receiver);
  await draft.fill('5');
  const resolved = online.getByRole('tab', { name: /حُسم النقص/ });
  if (await resolved.isVisible()) await resolved.click();
  await online.route('**/api/online-manager/settlements', route => route.abort('failed'), { times: 1 });
  await online.getByRole('button').filter({ hasText: reference }).click();
  const failed = online.getByRole('alert').filter({ hasText: 'تعذّر تحميل البيانات' });
  await failed.waitFor();
  assert.equal(await online.getByRole('dialog', { name: reference }).count(), 0);
  await check(online, 'settlement-offline');
  await failed.getByRole('button', { name: 'إعادة المحاولة' }).click();
  const refreshed = online.getByRole('dialog', { name: reference });
  await refreshed.waitFor();
  await refreshed.press('Escape');
  await draft.waitFor();
  assert.equal(await draft.inputValue(), '5');
  cashChange(-700, -3000);
});
