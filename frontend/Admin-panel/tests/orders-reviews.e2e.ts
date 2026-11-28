import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: Omar Khaled's order starts "pending"
// (shown as جديد) and holds two Damascus Lanterns; every review starts
// "pending" (shown as بانتظار).
const SEED = {
  orderCustomer: 'Omar Khaled',
  reviewText: 'Beautiful craftsmanship and premium finish.',
  orderProduct: 'Damascus Lantern',
};

// Logs in as the admin, like the other admin tests: the suite runs with one
// worker, because each login revokes the account's earlier tokens.
test('an admin changes an order status and publishes then hides a review', async ({ app, screen }) => {
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');
  const nav = screen.getByRole('navigation');

  // Sign in.
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 10_000 });

  // Orders list: GET /api/admin/orders.
  await nav.getByRole('button', 'إدارة الطلبات').tap();
  await expect(main.getByRole('heading', 'إدارة الطلبات', { level: 1 })).toBeVisible();
  const orderRow = main.getByRole('row').filter({ hasText: SEED.orderCustomer });
  await expect(orderRow).toBeVisible({ timeout: 10_000 });
  await expect(orderRow).toContainText('ORD-');
  await expect(orderRow.getByText('جديد', { exact: true })).toBeVisible();

  // Details: GET /api/admin/orders/{order}; status: POST orders/{order}/status.
  await orderRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض التفاصيل').tap();
  const orderDialog = screen.getByRole('dialog');
  await expect(orderDialog.getByText(SEED.orderProduct)).toBeVisible({ timeout: 10_000 });
  await orderDialog.getByLabel('حالة الطلب').selectOption('تم الشحن');
  await orderDialog.getByRole('button', 'حفظ الحالة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(orderRow.getByText('تم الشحن', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Put the seeded status back for the tests that read it.
  await orderRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض التفاصيل').tap();
  await screen.getByRole('dialog').getByLabel('حالة الطلب').selectOption('جديد');
  await screen.getByRole('dialog').getByRole('button', 'حفظ الحالة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  await expect(orderRow.getByText('جديد', { exact: true })).toBeVisible({ timeout: 10_000 });

  // Reviews list: GET /api/admin/reviews.
  // The sidebar button's name ends with a badge count that is still mock
  // (AdminLayout.jsx), so match the button by its text instead.
  await nav.getByRole('button').filter({ hasText: 'إدارة التقييمات' }).tap();
  await expect(main.getByRole('heading', 'إدارة التقييمات', { level: 1 })).toBeVisible();
  const reviewCard = main.getByRole('article').filter({ hasText: SEED.reviewText });
  await expect(reviewCard).toBeVisible({ timeout: 10_000 });
  await expect(reviewCard.getByText('بانتظار', { exact: true })).toBeVisible();

  // Publish, then hide: POST /api/admin/reviews/{source}/{review}/status.
  await reviewCard.getByRole('button', 'نشر').tap();
  await expect(reviewCard.getByText('منشور', { exact: true })).toBeVisible({ timeout: 10_000 });
  await reviewCard.getByRole('button', 'إخفاء').tap();
  await expect(reviewCard.getByText('مخفي', { exact: true })).toBeVisible({ timeout: 10_000 });
});
