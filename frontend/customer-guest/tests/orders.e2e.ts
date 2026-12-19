import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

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
  await expect(seededOrder.getByText('$299.00')).toBeVisible();
  await expect(main.getByRole('heading', 'لا طلبات بعد')).toHaveCount(0);
  await expect(main.getByRole('button', /تتبّع الطلب/)).toHaveCount(0);

  await seededOrder.getByRole('button', VIEW).tap();
  await expect(main.getByRole('heading', /^الطلب ORD-\d{8}-\d{4}$/)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('region', 'المنتجات').getByText('Mosaic Mirror')).toBeVisible();
  const receipt = main.getByRole('region', 'الملخص');
  await expect(receipt).toContainText(/الشحن\s*\$12\.50/);
  await expect(receipt).toContainText(/التغليف\s*\$30\.00/);
  await expect(receipt.getByText('$299.00')).toBeVisible();
  const delivery = main.getByRole('region', 'التوصيل والدفع');
  await expect(delivery.getByText('$8.25')).toHaveAttribute('dir', 'ltr');
  await expect(delivery).toContainText('رسم الشحن الأصلي مشمول في الإجمالي');
  await expect(delivery).not.toContainText('تُدفع للمندوب');
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  const englishDelivery = main.getByRole('region', 'Delivery and payment');
  await expect(englishDelivery.getByText('$8.25')).toHaveAttribute('dir', 'ltr');
  await expect(englishDelivery).toContainText('original shipping fee is already included in the total');
  await expect(englishDelivery).not.toContainText(/Pay the (?:courier|shipping cost)/);
  const summary = main.getByRole('region', 'Summary');
  await expect(summary.getByText('$299.00')).toBeVisible();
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
  await expect(stages.getByRole('listitem').nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(stages.getByText('21 نوفمبر 2026')).toBeVisible();
  await expect(main.getByRole('button', RETURNS)).toHaveCount(0);
  await expect(main.getByRole('button', /تتبّع/)).toHaveCount(0);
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
  await expect(screen.getByRole('alert').filter({ hasText: open })).toBeVisible({ timeout: 10_000 });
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
