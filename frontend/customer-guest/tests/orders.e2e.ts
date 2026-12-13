import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { toast } from './support/toast.ts';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: the demo
// customer has one completed order (3 × Mosaic Mirror, express shipping).
// Its number is ORD-<placed date>-<id>, so match the pattern, not the date.
// tests/checkout.e2e.ts places a second order (status "new") for the same
// customer, so this test picks the seeded order by its "delivered" status.
const ORDER_NUMBER = /^ORD-\d{8}-\d{4}$/;
const DELIVERED = 'تم التسليم';

test('a signed-in customer opens an order, its details and its tracking', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'حسابي').tap();
  // The account count includes orders created by earlier tests in this suite.
  // The seeded delivered order below is the stable contract for this journey.
  const ordersStat = main.getByRole('button', /^طلباتي\s*[٠-٩]+$/);
  await expect(ordersStat).toBeVisible({ timeout: 10_000 });
  await ordersStat.tap();

  // My orders lists the seeded order from GET /api/customers/orders.
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  const seededOrder = main.getByRole('listitem').filter({ hasText: DELIVERED });
  await expect(seededOrder).toHaveCount(1, { timeout: 10_000 });
  await expect(seededOrder.getByText(ORDER_NUMBER)).toHaveCount(1);
  await expect(main.getByText('لم تقم بأي طلب بعد')).toHaveCount(0);

  // Details come from GET /api/customers/orders/{cart}.
  await seededOrder.getByRole('button', /^عرض تفاصيل الطلب ORD-/).tap();
  await expect(main.getByRole('heading', /^تفاصيل الطلب ORD-\d{8}-\d{4}$/)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('list', 'منتجات الطلب').getByText('Mosaic Mirror')).toBeVisible();
  await expect(main.getByText(DELIVERED).first()).toBeVisible();
  await expect(main.getByRole('heading', 'طلب إرجاع اختياري')).toBeVisible();

  await main.getByRole('button', 'العودة إلى الطلبات').tap();
  await browser.route(/\/api\/customers\/orders\/\d+$/, async (route) => {
    const id = Number(new URL(route.request.url).pathname.split('/').pop());
    await route.fulfill({ status: 200, json: { data: { order: {
      id, order_number: 'ORD-SHIPPED', status: 'shipped', status_label: 'تم الشحن',
      shipped_at: '2026-11-21T00:00:00Z', product_carts: [], total_price: 0,
    } } } });
  });
  await seededOrder.getByRole('button', /^عرض تفاصيل الطلب ORD-/).tap();
  await expect(main.getByRole('heading', 'تفاصيل الطلب ORD-SHIPPED')).toBeVisible();
  await expect(main.getByRole('heading', 'طلب إرجاع اختياري')).toHaveCount(0);

  // Tracking comes from GET /api/customers/orders/{cart}/tracking.
  await main.getByRole('button', 'تتبّع الطلب').tap();
  await expect(main.getByRole('heading', 'تتبع الطلب')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/^رقم الطلب: ORD-\d{8}-\d{4}$/)).toBeVisible({ timeout: 10_000 });
  const steps = main.getByRole('list', 'مراحل الطلب');
  await expect(steps.getByRole('listitem')).toHaveCount(4);
  await expect(steps.getByText('تم استلام الطلب')).toBeVisible();
  await expect(steps.getByText('تم التسليم')).toBeVisible();
});

// #243: the seeded delivered order's return section, opened from My orders.
const RETURNS = 'طلب إرجاع اختياري';

test('a refused return request shows Arabic copy, never the server English', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/orders/*/return-requests', (route) => route.fulfill({
    status: 409,
    json: { message: 'This order already has an open return request.' },
  }));

  await app.open('/orders');
  await main.getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', /^عرض تفاصيل الطلب ORD-/).tap();
  const returns = main.getByRole('region', RETURNS);
  await expect(returns).toBeVisible({ timeout: 10_000 });
  await returns.getByRole('checkbox').first().check();
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();

  // Round 2: sending the request is an operation, so its failure is a Toast.
  const open = 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.';
  await expect(toast(screen, open)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(open)).toHaveCount(0);
  await expect(screen.getByText('open return request')).toHaveCount(0);
});

test('the return section speaks of products, not pieces', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/orders');
  await main.getByRole('listitem').filter({ hasText: DELIVERED }).getByRole('button', /^عرض تفاصيل الطلب ORD-/).tap();
  const returns = main.getByRole('region', RETURNS);
  await expect(returns).toBeVisible({ timeout: 10_000 });

  // Seeded: 3 × Mosaic Mirror, so three units to choose from.
  await expect(returns.getByRole('checkbox')).toHaveCount(3);
  await expect(returns).not.toContainText('قطع');
  await expect(returns.getByRole('checkbox', 'طلب إرجاع المنتج 1 من Mosaic Mirror')).toBeVisible();
  await returns.getByRole('button', 'إرسال طلب الإرجاع').tap();
  await expect(returns.getByRole('alert')).toHaveText('اختر منتجاً واحداً على الأقل لطلب الإرجاع.');
});
