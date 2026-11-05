import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders/CustomerActivitySeeder.php: the demo
// customer has one completed order (3 × Mosaic Mirror, express shipping).
// Its number is ORD-<placed date>-<id>, so match the pattern, not the date.
const ORDER_NUMBER = /^ORD-\d{8}-\d{4}$/;

test('a signed-in customer opens an order, its details and its tracking', async ({ app, screen }) => {
  const customer = credentials.user('customer');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  // Login lands on the account page; its orders count reads data.orders (one order).
  const ordersStat = main.getByRole('button', /^طلباتي\s*١$/);
  await expect(ordersStat).toBeVisible({ timeout: 10_000 });
  await ordersStat.tap();

  // My orders lists the seeded order from GET /api/customers/orders.
  await expect(main.getByRole('heading', 'طلباتي')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(ORDER_NUMBER)).toHaveCount(1, { timeout: 10_000 });
  await expect(main.getByText('لم تقم بأي طلب بعد')).toHaveCount(0);

  // Details come from GET /api/customers/orders/{cart}.
  await main.getByRole('button', /^عرض تفاصيل الطلب ORD-/).tap();
  await expect(main.getByRole('heading', /^تفاصيل الطلب ORD-\d{8}-\d{4}$/)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('list', 'منتجات الطلب').getByText('Mosaic Mirror')).toBeVisible();
  await expect(main.getByText('تم التسليم').first()).toBeVisible();

  // Tracking comes from GET /api/customers/orders/{cart}/tracking.
  await main.getByRole('button', 'تتبّع الطلب').tap();
  await expect(main.getByRole('heading', 'تتبع الطلب')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/^رقم الطلب: ORD-\d{8}-\d{4}$/)).toBeVisible({ timeout: 10_000 });
  const steps = main.getByRole('list', 'مراحل الطلب');
  await expect(steps.getByRole('listitem')).toHaveCount(4);
  await expect(steps.getByText('تم استلام الطلب')).toBeVisible();
  await expect(steps.getByText('تم التسليم')).toBeVisible();
});
