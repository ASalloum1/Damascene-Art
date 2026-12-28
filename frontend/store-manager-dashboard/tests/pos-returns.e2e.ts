import { choosePreference, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { unsavedForms } from '../../tests/support/unsavedText.mjs';
import { browserApi } from './support/staffSignIn';
import { formatCurrency } from '../../shared/staffCurrency.mjs';

test('invoice errors stay under the input and failed invoice loads can be retried', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await main.getByRole('button', 'بحث').tap();
  await expect.soft(field).toHaveAttribute('aria-invalid', 'true');
  await expect.soft(main.getByRole('alert')).toHaveText('أدخل الرقم.');
  await field.fill('POS-XYZ');
  await expect(field).toHaveAttribute('aria-invalid', 'false');
  await field.press('Enter');
  await expect.soft(field).toHaveAttribute('aria-describedby', 'lookup-status');
  await expect.soft(main.getByRole('alert')).toContainText('POS-123');
  await field.fill('POS-999999');
  await expect(main.getByRole('alert')).toHaveCount(0);
  await field.press('Enter');
  // The server knows no such invoice: that is a wrong number, and trying again changes nothing.
  await expect(main.getByRole('alert')).toHaveText('لم نعثر على فاتورة بهذا الرقم. راجع الرقم وحاول مرة أخرى.');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(main.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  // A server that did not answer is another matter.
  let down = true;
  await browser.route('**/api/store-manager/pos/return-sales?*', (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.continue()));
  await field.press('Enter');
  await expect(main.getByText('تعذّر تحميل الفاتورة')).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'false');
  down = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('alert')).toHaveText('لم نعثر على فاتورة بهذا الرقم. راجع الرقم وحاول مرة أخرى.');
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toHaveCount(0);
});

test('combined entry keeps online receipt guidance and the delivery status', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const help = main.getByRole('button', 'العميل بلا رقم طلب');
  await expect(help).toBeVisible();
  await help.tap();
  await expect(screen.getByText('اطلب من العميل فتح الطلب من حسابه أو إحضار الإيصال.')).toBeVisible();
  const orders = (await browserApi(browser, '/api/store-manager/orders')).payload.data.orders;
  const number = orders.find(order => /ORD-\d{8}-0001/.test(order.order_number)).order_number;
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await field.fill(number);
  await field.press('Enter');
  await expect(main.getByRole('heading', 'منتجات الطلب ' + number)).toBeVisible();
  await expect(main.getByText('طلب مسلّم للعميل.', { exact: true })).toBeVisible();
  await expect(screen.getByText('اطلب من العميل فتح الطلب من حسابه أو إحضار الإيصال.')).toHaveCount(0);
});

test('receipt search routes both number types and the page lists the recent sales', { session: 'store-manager' }, async ({ app, screen }) => {
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  const number = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  await expect(number).toBeVisible({ timeout: 8000 });
  await number.fill('ORD-20010101-9999');
  await number.press('Enter');
  await expect(main.getByRole('alert')).toContainText('لم نعثر على طلب بهذا الرقم');
  await number.fill('pos-999999');
  await number.press('Enter');
  await expect(main.getByRole('alert')).toContainText('لم نعثر على فاتورة بهذا الرقم');
  await number.fill('');
  await expect(main.getByRole('region', 'مبيعات آخر 3 أيام')).toContainText('لا مبيعات ضمن مهلة الإرجاع.');
});

test('a sellable POS return pays one refund and records one restock at the selling branch', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await expect(main.getByTestId('daily-workbench')).toBeVisible({ timeout: 15_000 });

  // Two real sales distinguish the latest lookup from the first invoice opened.
  const tab = crypto.randomUUID();
  expect((await browserApi(browser, '/api/store-manager/pos/draft/lease', 'POST', { tab_id: tab })).status).toBe(200);
  const found = await browserApi(browser, '/api/store-manager/pos/products?search=Mosaic%20Mirror');
  const product = found.payload.data.products[0];
  async function sell(revision: number, total: string) {
    const line = await browserApi(browser, '/api/store-manager/pos/draft/line', 'PUT', { tab_id: tab, revision, product_id: product.id, quantity: 1 });
    expect(line.status).toBe(200);
    const draft = { tab_id: tab, revision: line.payload.revision };
    expect((await browserApi(browser, '/api/store-manager/pos/draft/review', 'POST', draft)).status).toBe(200);
    const sold = await browserApi(browser, '/api/store-manager/pos/draft/sale', 'POST', { ...draft, confirmation_key: crypto.randomUUID(), prices: [], final_total: total });
    expect(sold.status).toBe(201);
    const next = await browserApi(browser, '/api/store-manager/pos/draft/edit', 'POST', draft);
    expect(next.status).toBe(200);
    return { invoice: sold.payload.sale.sale_number, revision: next.payload.revision };
  }
  const firstSale = await sell(0, '15.00');
  const { invoice } = await sell(firstSale.revision, '12.50');
  expect((await browserApi(browser, '/api/store-manager/pos/draft/lease', 'DELETE', { tab_id: tab })).status).toBe(204);
  await app.open('/store/returns');
  const sections = main.getByRole('tablist', 'أقسام الإرجاع');
  await expect(sections.getByRole('tab')).toHaveCount(4);
  // The recent sales stand on the page, each with what was in it.
  const recent = main.getByRole('region', 'مبيعات آخر 3 أيام');
  const saleRow = recent.getByRole('listitem').filter({ hasText: invoice });
  await expect(saleRow).toContainText('Mosaic Mirror');
  await expect(saleRow).toContainText('$12.50');
  await expect(saleRow).toContainText(/· \d{2}:\d{2}/);
  const rowVisibility = await browser.evaluate((number) => {
    const row = [...document.querySelectorAll('main li')].find(row => row.textContent?.includes(number));
    return row && getComputedStyle(row).contentVisibility;
  }, invoice);
  expect(rowVisibility).toBe('auto');
  const field = main.getByLabel('رقم الطلب أو فاتورة بيع الفرع');
  async function revisitReceipt() {
    await sections.getByRole('tab', /^التالف/).tap();
    await expect(main.getByRole('heading', /^سجل التالف المشترك/)).toBeVisible();
    await sections.getByRole('tab', /^استلام الإرجاع/).tap();
  }
  await field.fill(firstSale.invoice);
  await field.press('Enter');
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + firstSale.invoice)).toBeVisible();
  await field.fill(invoice);
  await main.getByRole('button', 'بحث').tap();
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + invoice)).toBeVisible();
  await revisitReceipt();
  await expect(field).toHaveValue(invoice);
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + invoice)).toBeVisible();
  const orders = (await browserApi(browser, '/api/store-manager/orders')).payload.data.orders;
  const online = orders.find(order => /ORD-\d{8}-0001/.test(order.order_number)).order_number;
  await field.fill(online);
  await field.press('Enter');
  await expect(main.getByRole('heading', 'منتجات الطلب ' + online)).toBeVisible();
  await revisitReceipt();
  await expect(field).toHaveValue(online);
  await expect(main.getByRole('heading', 'منتجات الطلب ' + online)).toBeVisible();
  await field.fill(invoice);
  await field.press('Enter');
  await expect(main.getByRole('heading', 'منتجات الفاتورة ' + invoice)).toBeVisible();
  // Nothing is decided before the press, and one press takes the piece and decides it.
  await expect(main.getByRole('checkbox', 'Mosaic Mirror')).not.toBeChecked();
  await expect(main.getByRole('button', 'تأكيد القرار')).toBeDisabled();
  await main.getByRole('button', 'قبول: سليمة إلى المخزون Mosaic Mirror').tap();
  await expect(main.getByRole('checkbox', 'Mosaic Mirror')).toBeChecked();
  expect(await unsavedForms(browser)).toBe(1);
  await main.getByRole('button', 'تأكيد القرار').tap();
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(refund).toContainText('$12.50');
  // #179: the server holds the draft now, and later the payout, so leaving asks nothing.
  expect(await unsavedForms(browser)).toBe(0);
  await refund.press('Escape');
  await expect(main.getByText('محفوظ في المسودات. أكّد الآن أو أكمله لاحقاً.')).toBeVisible();
  // After a look at another tab the receipt goes on with this draft and makes no second one.
  await revisitReceipt();
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect(refund).toContainText('$12.50');
  await refund.press('Escape');
  const kept = (await browserApi(browser, '/api/store-manager/pos/returns')).payload.data;
  expect(kept.filter(draft => draft.sale_number === invoice)).toHaveLength(1);
  await sections.getByRole('tab', /^المسودات/).tap();
  let unavailable = true;
  await browser.route('**/api/store-manager/pos/return-sales?*', async route => {
    if (!unavailable) return route.continue();
    await route.fulfill({ status: 503, json: {} });
  });
  await main.getByRole('button', 'فتح الفاتورة ' + invoice).tap();
  await expect(main.getByText('تعذّر تحميل الفاتورة')).toBeVisible();
  unavailable = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await main.getByRole('button', 'تأكيد القرار').tap();
  // The button names the money. Once it is paid the window closes by itself and the page is ready for the next customer.
  await refund.getByRole('button', 'ردّ $12.50 للعميل').tap();
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert')).toContainText('رُدّ $12.50 للعميل وسُجّل إرجاع');
  await expect(refund).toHaveCount(0);
  expect(await unsavedForms(browser)).toBe(0);
  await expect(field).toHaveValue('');
  await expect(saleRow).toContainText('أُرجع كله');
  await openFromRail(screen, 'التقارير والإحصائيات');
  // What was given back opens beside the report, from its line in the summary (#404).
  await main.getByRole('region', 'ملخص الفترة').getByRole('button', /^ردّ بيع الفرع/).tap();
  const refunds = screen.getByRole('dialog', 'المبالغ المردودة');
  await expect(refunds.getByRole('row').filter({ hasText: invoice })).toContainText('$12.50');
  await refunds.getByRole('button', 'إغلاق').tap();
  await expect(refunds).toHaveCount(0);
  await main.getByRole('tab', 'الخزينة').tap();
  const treasury = main.getByRole('region', 'حركات الخزينة').getByRole('row').filter({ hasText: 'ردّ بيع الفرع' });
  await expect(treasury).toContainText('إرجاع بيع الفرع');
  await expect(treasury).toContainText('−$12.50');
  await openFromRail(screen, 'السجل اليومي');
  const log = (await browserApi(browser, '/api/store-manager/daily-log')).payload.data;
  const restocks = log.movements.filter(row => row.type === 'pos_return_restock');
  expect(restocks).toHaveLength(1);
  expect(restocks[0].reference).toBe(invoice);
  expect(restocks[0].quantity_delta).toBe(1);
  const payments = log.movements.filter(row => row.type === 'pos_return_refund');
  expect(payments).toHaveLength(1);
  expect(payments[0].reference).toBe(invoice + ' · −$12.50');
  const table = main.getByRole('table', 'البيع والمرتجعات');
  const payment = table.getByRole('row').filter({ hasText: 'مرتجع حضوري' });
  await expect(payment).toHaveCount(1);
  await expect(payment).toContainText('Mosaic Mirror');
  await expect(payment).toContainText('قطعة واحدة');
  await expect(payment.getByRole('cell').nth(3)).toHaveText('−$12.50');
  await expect(table).not.toContainText('إرجاع بيع الفرع');
  await expect(table).not.toContainText('ردّ بيع الفرع');
  await expect(main.getByText('المرتجعات −$12.50')).toBeVisible();
  await payment.getByRole('button', /^POS-RET-\d+$/).tap();
  const details = screen.getByTestId('entry-panel');
  const returned = details.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('cell');
  await expect(details.getByRole('definition').filter({ hasText: invoice })).toBeVisible();
  await expect(returned).toHaveText(['1']);
  await expect(details).toContainText('−$12.50');
  await details.press('Escape');
  await main.getByRole('searchbox').fill(invoice);
  await expect(payment).toHaveCount(1);
  await expect(main.getByText('المبيعات $12.50')).toBeVisible();
  await expect(main.getByText('المرتجعات −$12.50')).toBeVisible();

  // A second receipt with no cash payout is still visible alongside the paid return.
  const path = '/api/store-manager/pos/returns';
  const first = (await browserApi(browser, '/api/store-manager/pos/return-sales?invoice=' + firstSale.invoice)).payload.data;
  const draft = await browserApi(browser, path, 'POST', {
    sale_id: first.id,
    items: [{ sale_item_id: first.items[0].id, unit_ordinal: 1, outcome: 'sellable', amount: '0.00' }],
  });
  expect(draft.status).toBe(201);
  const { id, revision } = draft.payload.data;
  expect((await browserApi(browser, path + '/' + id + '/confirm', 'POST', { revision })).status).toBe(200);
  await browser.reload();
  const unpaid = table.getByRole('row').filter({ hasText: 'POS-RET-' + id });
  await expect(unpaid).toContainText('مرتجع حضوري');
  await expect(unpaid.getByRole('cell').nth(3)).toHaveText('$0');
  await expect(main.getByText('المرتجعات −$12.50')).toBeVisible();
  await unpaid.getByRole('button', 'POS-RET-' + id).tap();
  await expect(details.getByRole('definition').filter({ hasText: firstSale.invoice })).toBeVisible();
  await expect(returned).toHaveText(['1']);
});

test('a stale refund shows the pieces and amount confirmed on another screen', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/pos');
  const main = screen.getByRole('main');
  const add = main.getByRole('button', 'إضافة Mosaic Mirror');
  await add.tap();
  await add.tap();
  await main.getByRole('button', 'مراجعة الفاتورة').tap();
  await screen.getByRole('dialog').getByRole('button', 'تثبيت البيع').tap();
  const receipt = main.getByRole('article', 'فاتورة البيع المؤكد');
  await expect(receipt).toBeVisible();
  const invoice = (await receipt.textContent()).match(/POS-\d+/)?.[0];
  expect(invoice).toBeTruthy();

  await app.open('/store/returns');
  await main.getByRole('button', 'إرجاع من ' + invoice).tap();
  await main.getByRole('button', 'قبول: سليمة إلى المخزون Mosaic Mirror، القطعة 1').tap();
  await main.getByRole('button', 'تأكيد القرار').tap();
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  await expect(refund).toContainText('القطعة 1 · سليمة');
  const path = '/api/store-manager/pos/returns';
  const draft = (await browserApi(browser, path)).payload.data.find(row => row.sale_number === invoice);
  const update = await browserApi(browser, path + '/' + draft.id, 'PATCH', {
    sale_id: draft.sale_id, revision: draft.revision,
    items: [{ sale_item_id: draft.items[0].sale_item_id, unit_ordinal: 2, outcome: 'damaged', amount: '7.25' }],
  });
  expect(update.status).toBe(200);
  const pay = refund.getByRole('button', /^ردّ \$[\d.,]+ للعميل/);
  await pay.tap();
  await expect(screen.getByText('تغيّرت المسودة. افتحها من جديد.')).toBeVisible();
  expect((await browserApi(browser, path + '/' + draft.id + '/confirm', 'POST', { revision: update.payload.data.revision })).status).toBe(200);
  await pay.tap();
  await expect(refund.getByRole('region', 'ملخّص الصرف')).toContainText('$7.25');
  await expect(refund.getByRole('list', 'بنود فاتورة الإرجاع')).toHaveText(/القطعة 2 · تالفة/);
  await expect(refund.getByRole('listitem')).toHaveCount(1);
  await expect(screen.getByText('سُجّل هذا الإرجاع مسبقاً. نعرض النتيجة المحفوظة.')).toBeVisible();
});

test('leaving a reason edit unsaved keeps the mixed reasons on the online draft', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/returns');
  const orders = (await browserApi(browser, '/api/store-manager/orders')).payload.data.orders;
  const number = orders.find(order => /ORD-\d{8}-0001/.test(order.order_number)).order_number;
  const lookup = await browserApi(browser, '/api/store-manager/return-orders?order_number=' + number);
  const line = lookup.payload.data.order.items[0].product_cart_id;
  const path = '/api/store-manager/return-visits';
  const created = await browserApi(browser, path, 'POST', {
    order_number: number,
    items: [
      { product_cart_id: line, unit_ordinal: 1, decision: 'accepted_sellable', reason: 'customer_preference', refund_amount: '12.35' },
      { product_cart_id: line, unit_ordinal: 2, decision: 'promised', reason: 'arrival_damage' },
      { product_cart_id: line, unit_ordinal: 3, decision: 'rejected', reason: 'other' },
    ],
  });
  expect(created.status).toBe(201);
  const draft = created.payload.data.visit;
  await app.open('/store/returns?section=receipt&invoice=' + draft.id);
  const refund = screen.getByRole('dialog', 'ردّ المبلغ');
  const reason = refund.getByRole('combobox', 'سبب الإرجاع');
  // The draft opens on its pieces, all three decided as they were saved; the reason belongs to the refund.
  const main = screen.getByRole('main');
  await expect(main.getByText('القطع المختارة: 3، الجاهز: 3', { exact: true })).toBeVisible();
  await expect(refund).toHaveCount(0);
  await main.getByRole('button', 'تأكيد القرار').tap();
  await expect(reason).toHaveValue('');
  await reason.selectOption({ value: 'store_error' });
  await expect(reason).toHaveValue('store_error');
  await refund.press('Escape');
  await expect(refund).toHaveCount(0);
  const saved = (await browserApi(browser, path)).payload.data.drafts.find(row => row.id === draft.id);
  expect(saved.preview_fingerprint).toBe(draft.preview_fingerprint);
  expect(saved.items.map(item => item.reason)).toEqual(['customer_preference', 'arrival_damage', 'other']);
  // The order's number would go on with this draft in the next test.
  expect((await browserApi(browser, path + '/' + draft.id, 'DELETE')).status).toBeLessThan(300);
});

test('online inspection shows each saved share and one payout for the visit', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/returns');
  const main = screen.getByRole('main');
  // A page that has just arrived takes the cursor to its search, and that closes an open account menu.
  await expect(main.getByLabel('رقم الطلب أو فاتورة بيع الفرع')).toBeFocused();
  await choosePreference(screen, 'اللغة', 'English');
  const orders = (await browserApi(browser, '/api/store-manager/orders')).payload.data.orders;
  const number = orders.find(order => /ORD-\d{8}-0001/.test(order.order_number)).order_number;
  const lookup = await browserApi(browser, '/api/store-manager/return-orders?order_number=' + number);
  const { payment_method, shipping_fee } = lookup.payload.data.order;
  expect(payment_method).toBe('cash_on_delivery');
  expect(shipping_fee).toBeGreaterThan(0);
  await main.getByLabel('Order or in-store invoice number').fill(number);
  await main.getByRole('button', 'Search').tap();
  await expect(main.getByRole('heading', 'Order products ' + number)).toBeVisible();
  const first = main.getByRole('article').filter({ hasText: 'Mosaic Mirror, piece 1' });
  await expect(first).toContainText('Unit share $85.50');
  await expect(first).toContainText('of 3 pieces');
  await main.getByRole('button', 'Accept: sellable, to stock Mosaic Mirror, piece 1').tap();
  await expect(first.getByRole('textbox', /Refund amount/)).toHaveValue('85.50');
  await main.getByRole('button', 'Confirm decision').tap();
  const refund = screen.getByRole('dialog', 'Refund');
  await expect(refund).toContainText('1 piece · ' + number);
  await expect(refund.getByRole('listitem')).toContainText('$85.50');
  await expect(refund.getByLabel(/^Amount refunded to the customer/)).toHaveCount(0);
  await expect(refund.getByRole('region', 'Payout summary')).toContainText('$85.50');
  const payout = browser.locator('#refunded-amount');
  await expect(payout).toHaveText('$85.50');
  await expect(refund.getByText('Shipping refund')).toHaveCount(0);
  await refund.getByRole('button', 'Back to the pieces').tap();
  await first.getByRole('textbox', /Refund amount/).fill('18.75');
  await main.getByRole('button', 'Confirm decision').tap();
  await expect(refund.getByRole('listitem')).toContainText('$18.75');
  const reason = refund.getByRole('combobox', 'Return reason');
  await reason.selectOption({ value: 'store_error' });
  await expect(refund.getByRole('button', /^Pay \$[\d.,]+ to the customer/)).toBeEnabled();
  await expect(reason).toHaveValue('store_error');
  await expect(payout).toHaveText('$18.75');
  await expect(refund.getByText('Shipping refund')).toHaveCount(0);
  await refund.getByRole('button', 'Back to the pieces').tap();
  for (const piece of [2, 3]) {
    const name = 'Mosaic Mirror, piece ' + piece;
    await main.getByRole('button', 'Accept: sellable, to stock ' + name).tap();
    await expect(main.getByRole('textbox', 'Refund amount ' + name)).toHaveValue('85.50');
  }
  await main.getByRole('textbox', 'Refund amount Mosaic Mirror, piece 2').fill('22.50');
  await main.getByRole('button', 'Confirm decision').tap();
  await expect(refund.getByRole('listitem')).toHaveCount(3);
  await expect(refund.getByRole('listitem').filter({ hasText: 'Piece 1' })).toContainText('$18.75');
  await expect(refund.getByRole('listitem').filter({ hasText: 'Piece 2' })).toContainText('$22.50');
  await expect(refund.getByRole('listitem').filter({ hasText: 'Piece 3' })).toContainText('$85.50');
  await expect(payout).toHaveText('$126.75');
  await expect(refund.getByText('Shipping refund')).toHaveCount(0);
  await reason.selectOption({ value: 'store_error' });
  await expect(reason).toHaveValue('store_error');
  const pay = refund.getByRole('button', /^Pay \$[\d.,]+ to the customer/);
  await expect(pay).toBeEnabled();
  await expect(refund.getByRole('region', 'Payout summary')).toContainText('Shipping refund ' + formatCurrency(shipping_fee));
  await expect(browser.locator('#refund-total')).toHaveText('$126.75');
  const total = 126.75 + shipping_fee;
  await expect(payout).toHaveText(formatCurrency(total));
  await expect(pay).toContainText(formatCurrency(total));
  const confirmation = browser.waitForResponse('**/api/store-manager/return-visits/*/confirm');
  await pay.tap();
  const visit = (await (await confirmation).json()).data.visit;
  expect(visit.status).toBe('confirmed');
  expect(visit.actual_paid).toBe(total);
  await expect(refund.getByRole('status').filter({ hasText: 'Refund paid and inventory updated.' })).toBeVisible();
  await expect(payout).toHaveText(formatCurrency(total));
  const report = await browserApi(browser, '/api/store-manager/reports/financial');
  const recorded = report.payload.data.returns.filter(row => row.channel === 'online' && row.order_number === number);
  expect(recorded).toHaveLength(1);
  expect(recorded[0].id).toBe(visit.id);
  expect(recorded[0].amount).toBe(total.toFixed(2));
});
