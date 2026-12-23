import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: the demo
// customer has one completed order (3 × Mosaic Mirror, cash on delivery, standard
// shipping), with a date on each recorded stage, delivery included.
// Its number is ORD-<placed date>-<id>, so match the pattern, not the date.
// tests/checkout.e2e.ts places a second order (status "new") for the same
// customer, so this test picks the seeded order by its "delivered" status.
const ORDER_NUMBER = /^ORD-\d{8}-\d{4}$/;
const DELIVERED = 'تم التسليم';

const PAST = /^طلبات سابقة/;
const VIEW = /^عرض الطلب ORD-/;

test('a past order pairs its labelled delivery date with an outlined view button', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/orders');
  const row = screen.getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED });
  await expect(row.getByText('Mosaic Mirror')).toBeVisible({ timeout: 10_000 });
  await expect(row).toContainText(/تاريخ التسليم:\s*[0-9]/);
  await expect(row.getByRole('button', VIEW)).toBeVisible();
  await browser.evaluate(() => {
    const orders = document.querySelectorAll('main li');
    const delivered = [...orders].find((item) => item.textContent?.includes('تاريخ التسليم'));
    delivered?.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await agent.assert(
    'In the Mosaic Mirror past-order row, the delivery date and its تاريخ التسليم label read together beneath the product name. The عرض الطلب action on the other side of that row looks like a compact outlined button with a light interior and a visible border.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a customer opens a regular order with its products, return form and inline stages', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/account');
  await main.getByRole('button', /^طلباتي\s*[0-9]+$/).tap();
  await expect(browser).toHaveURL('/orders');
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  const seededOrder = main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED });
  await expect(seededOrder).toHaveCount(1, { timeout: 10_000 });
  await expect(seededOrder.getByText(ORDER_NUMBER)).toHaveCount(1);
  await expect(seededOrder.getByText('Mosaic Mirror')).toBeVisible();
  // E2ECheckoutInventorySeeder adds the fees accepted with this older order.
  await expect(seededOrder.getByText('$299', { exact: true })).toBeVisible();
  await expect(main.getByRole('heading', 'لا طلبات بعد')).toHaveCount(0);
  await expect(main.getByRole('button', /تتبّع الطلب/)).toHaveCount(0);

  await seededOrder.getByRole('button', VIEW).tap();
  await expect(main.getByRole('heading', /^الطلب ORD-\d{8}-\d{4}$/)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'المنتجات').getByText('Mosaic Mirror')).toBeVisible();
  const receipt = main.getByRole('region', 'الملخص');
  await expect(receipt).toContainText(/الشحن\s*\$12\.50/);
  await expect(receipt).toContainText(/التغليف\s*\$30(?![\d.])/);
  await expect(receipt.getByText('$299', { exact: true })).toBeVisible();
  // The courier price shows in the receipt only; this older order's saved fee is already its shipping row.
  await expect(main.getByRole('region', 'التوصيل والدفع')).toBeVisible();
  await expect(main.getByText('$8.25')).toHaveCount(0);
  await expect(receipt).not.toContainText('المبلغ الكلي');
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByRole('region', 'Delivery and payment')).toBeVisible();
  await expect(main.getByText('$8.25')).toHaveCount(0);
  const summary = main.getByRole('region', 'Summary');
  await expect(summary.getByText('$299', { exact: true })).toBeVisible();
  await expect(summary.getByText('$12.50')).toBeVisible();
  await expect(summary.getByText('$8.25')).toHaveCount(0);
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');
  const steps = main.getByRole('list', 'مراحل الطلب: تم التسليم').getByRole('listitem');
  await expect(steps).toHaveCount(4);
  await expect(steps.nth(3)).toContainText(DELIVERED);
  await expect(steps.nth(3)).not.toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(3)).not.toContainText('هنا الآن');
  // The seeded order records its delivery, so the last step shows that date.
  await expect(steps.nth(3)).toContainText(/[0-9]/);
  const trigger = main.getByRole('button', RETURNS);
  await trigger.tap();
  const dialog = screen.getByRole('dialog', RETURNS);
  await expect(dialog.getByRole('checkbox').first()).toBeFocused();
  await browser.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await main.getByRole('button', 'العودة إلى الطلبات').tap();
  await expect(seededOrder).toBeVisible();
});

test('recorded dates stay on their own stage in both the current card and legacy tracking destination', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const order = {
    id: 71, order_number: 'ORD-SHIPPED', status: 'shipped', items_count: 1, total_price: 40,
    shipping: { city: 'Berlin', country: 'DE' },
    placed_at: '2026-11-18T12:00:00Z',
    product_carts: [{ id: 12, product: { name: 'Copper Tray' }, count: 1, sum_price: 40 }],
    tracking_steps: [
      { key: 'new', date: '2026-11-18T12:00:00Z' },
      { key: 'processing', date: null },
      { key: 'shipped', date: '2026-11-21T12:00:00Z' },
      { key: 'completed', date: null },
    ],
  };
  await browser.route('**/api/customers/orders', (route) => route.fulfill({ json: { data: { orders: [order] } } }));
  await browser.route('**/api/customers/orders/71', (route) => route.fulfill({ json: { data: { order } } }));
  await app.open('/tracking');
  await expect(browser).toHaveURL('/orders');
  const card = main.getByRole('region', /^طلبات جارية/);
  await expect(card.getByText('Copper Tray')).toBeVisible({ timeout: 10_000 });
  await expect(card.getByRole('button', 'عرض الطلب ORD-SHIPPED')).toBeVisible();
  const stages = main.getByRole('list', 'مراحل الطلب: تم الشحن');
  await expect(stages.getByRole('listitem')).toHaveCount(4);
  await expect(stages.getByRole('listitem').nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(stages.getByRole('listitem').nth(0)).toContainText('18');
  await expect(stages.getByRole('listitem').nth(1)).not.toContainText(/[0-9]/);
  await expect(stages.getByRole('listitem').nth(2)).toContainText('21');
  await expect(card.getByRole('button', /تتبّع/)).toHaveCount(0);

  await app.open('/tracking/71');
  await expect(browser).toHaveURL('/orders/71');
  await expect(main.getByRole('heading', 'الطلب ORD-SHIPPED')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'التوصيل والدفع')).toContainText('Berlin، ألمانيا');
  await expect(stages.getByRole('listitem').nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(stages.getByText('21 نوفمبر 2026')).toBeVisible();
  await expect(main.getByRole('button', RETURNS)).toHaveCount(0);
  await expect(main.getByRole('button', /تتبّع/)).toHaveCount(0);
});

// ADR 0027: whether the courier price reads as a note under the card's total, and whether the receipt
// builds up to «المبلغ الكلي» as the final amount, is in the pixels. CI has no model, so it runs with
// --exclude-tag live-model. The row texts and amounts stay locator checks in the store-manager
// order-fulfillment test, which ships a real order.
test('a shipped order shows the courier price as a note and ends its receipt on the grand total', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = screen.getByRole('main');
  const order = {
    id: 72, order_number: 'ORD-COURIER', status: 'shipped', items_count: 2, products_count: 1,
    subtotal: 190, discount: 0, shipping_cost: 0, wrapping_cost: 0, total_price: 190,
    payment_method: 'cash_on_delivery', placed_at: '2026-12-12T12:00:00Z', shipped_at: '2026-12-14T12:00:00Z',
    shipping: { pay_courier_separately: true, agreed_shipping_price: 12.5, country: 'SY', city: 'Damascus', address: 'Al-Hamidiyah Street 12' },
    product_carts: [{ id: 21, product: { name: 'Damascus Lantern' }, count: 2, sum_price: 190 }],
    tracking_steps: [
      { key: 'new', date: '2026-12-12T12:00:00Z' },
      { key: 'processing', date: '2026-12-13T12:00:00Z' },
      { key: 'shipped', date: '2026-12-14T12:00:00Z' },
      { key: 'completed', date: null },
    ],
  };
  await browser.route('**/api/customers/orders', (route) => route.fulfill({ json: { data: { orders: [order] } } }));
  await browser.route('**/api/customers/orders/72', (route) => route.fulfill({ json: { data: { order } } }));
  await browser.setViewport({ width: 1440, height: 900 });

  await app.open('/orders');
  const card = main.getByRole('region', /^طلبات جارية/);
  await expect(card.getByText('$12.50 للمندوب عند الاستلام')).toBeVisible({ timeout: 10_000 });
  await agent.assert(
    'In the current order card, the line "$12.50 للمندوب عند الاستلام" under the order amount $190 is set in visibly smaller, lighter grey text than $190, not in the same bold dark style or larger.',
    { vision: true, timeout: 120_000 },
  );

  await app.open('/orders/72');
  await expect(main.getByRole('heading', 'الطلب ORD-COURIER')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'التوصيل والدفع')).toContainText('سوريا');
  await expect(main.getByText('المبلغ الكلي')).toBeVisible();
  await agent.assert(
    'The order summary lists «إجمالي الطلب» $190, then «الشحن (للمندوب)» $12.50, then «المبلغ الكلي» $202.50 as its last row, and «المبلغ الكلي» is emphasized as the final amount, at least as prominent as «إجمالي الطلب» and more than the courier shipping row.',
    { vision: true, timeout: 120_000 },
  );
});

// #243: the seeded delivered order's return dialog, opened from My orders.
const RETURNS = 'طلب إرجاع اختياري';

test('a refused return request shows Arabic copy, never the server English', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/orders/*/return-requests', (route) => route.fulfill({
    status: 409,
    json: { message: 'This order already has an open return request.' },
  }));

  await app.open('/orders');
  await main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', VIEW).tap();
  await main.getByRole('button', RETURNS).tap();
  const returns = screen.getByRole('dialog', RETURNS);
  await expect(returns).toBeVisible({ timeout: 10_000 });
  await returns.getByRole('checkbox').first().check();
  await returns.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 1').selectOption({ value: 'store_error' });
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();

  // A refused submit is an operation error: the app's toast tells it (ADR 0034), and the
  // dialog stays open with no inline alert of its own.
  const open = 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.';
  await expect(toast(screen, open)).toBeVisible({ timeout: 10_000 });
  await expect(returns).toBeVisible();
  await expect(returns.getByRole('alert')).toHaveCount(0);
  await expect(main.getByText(open)).toHaveCount(0);
  await expect(screen.getByText('open return request')).toHaveCount(0);
});

test('the return dialog validates selections and speaks of products, not pieces', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/orders');
  await main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', VIEW).tap();
  await main.getByRole('button', RETURNS).tap();
  const returns = screen.getByRole('dialog', RETURNS);
  await expect(returns).toBeVisible({ timeout: 10_000 });

  // Seeded: 3 × Mosaic Mirror, so three units to choose from.
  await expect(returns.getByRole('checkbox')).toHaveCount(3);
  await expect(returns).not.toContainText('قطع');
  await expect(returns.getByRole('checkbox', 'طلب إرجاع الوحدة 1 من Mosaic Mirror')).toBeVisible();
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();
  await expect(returns.getByRole('alert')).toHaveText('اختر منتجًا واحدًا على الأقل لطلب الإرجاع.');
  await returns.getByRole('checkbox').nth(1).check();
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();
  const reason = returns.getByRole('combobox', 'سبب طلب الإرجاع للوحدة 2');
  await expect(reason).toBeFocused();
  await expect(returns.getByRole('alert')).toHaveText('حدّد سبب الإرجاع لهذه الوحدة.');
  await reason.selectOption({ value: 'arrival_damage' });
  await expect(returns.getByRole('alert')).toHaveCount(0);
  await returns.getByRole('button', 'إغلاق').tap();
  await expect(main.getByRole('button', RETURNS)).toBeFocused();
});

// #179: what the seeded customer cannot show.
test('orders that fail to load say so in a card, in the page language, and load again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  const list = '**/api/customers/orders';
  const one = '**/api/customers/orders/*';
  const down = { status: 500, json: { message: 'Internal error' } };
  await browser.route(list, (route) => route.fulfill(down));
  await browser.route(one, (route) => route.fulfill(down));
  await app.open('/orders');
  const card = main.getByRole('alert');
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.', { timeout: 10_000 });
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(card).toContainText('Something went wrong on the server. Try again shortly.');
  await header.getByRole('radio', 'العربية').tap();
  await browser.keyboard.press('Escape');
  await browser.unroute(list);
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', VIEW).tap();

  // The order's own page.
  await expect(card).toContainText('حدث خطأ في الخادم، أعد المحاولة بعد قليل.', { timeout: 10_000 });
  await browser.unroute(one);
  await card.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('heading', /^الطلب ORD-/)).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveCount(0);
});

test('the return form words its messages in the language chosen after them', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  await app.open('/orders');
  await main.getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', VIEW).tap();
  await main.getByRole('button', RETURNS).tap();
  const returns = screen.getByRole('dialog', RETURNS);
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();
  await expect(returns.getByRole('alert')).toHaveText('اختر منتجًا واحدًا على الأقل لطلب الإرجاع.');
  await returns.getByRole('button', 'إغلاق').tap();
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await browser.keyboard.press('Escape');
  await main.getByRole('button', 'Optional return request').tap();
  await expect(screen.getByRole('dialog', 'Optional return request').getByRole('alert')).toHaveText('Choose at least one product to return.');
});

test('one long word in an order stays inside the page on a phone', { session: 'customer' }, async ({ app, browser, screen }) => {
  const word = 'شارعطويلجدابدونفراغات'.repeat(3);
  await browser.route('**/api/customers/orders/*', async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    body.data.order.shipping.street = word;
    body.data.order.product_carts[0].product = { ...body.data.order.product_carts[0].product, name: word, english_name: word };
    return route.fulfill({ status: 200, json: body });
  });
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/orders');
  await screen.getByRole('main').getByRole('region', PAST).getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', VIEW).tap();
  await expect(screen.getByRole('main').getByRole('region', 'المنتجات').getByText(word)).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('main').getByRole('region', 'التوصيل والدفع')).toContainText(word);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
