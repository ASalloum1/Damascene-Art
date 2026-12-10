import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/CouponSeeder.php: VIP25 belongs to
// customer1 (Rama Ali). customer2 is Omar Khaled.
test('an online manager issues a VIP coupon to one customer and moves it to another', { session: 'online-manager' }, async ({ app, screen }) => {
  const code = `LOYAL${String(Date.now()).slice(-8)}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');

  await app.open('/store/coupons');
  await expect(main.getByRole('heading', 'الكوبونات', { exact: true })).toBeVisible();
  await expect(main.getByRole('row').filter({ hasText: 'VIP25' })).toContainText('Rama Ali');

  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  await dialog.getByLabel('اسم الكوبون').fill('Loyal customer');
  await dialog.getByLabel('رمز الكوبون').fill('VIP25');
  await dialog.getByLabel('نوع الجمهور').selectOption({ value: 'vip' });
  await dialog.getByLabel('العميل').selectOption({ label: 'Omar Khaled (customer2@example.com)' });
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog.getByText('هذا الرمز مستخدم لكوبون آخر')).toBeVisible();

  await dialog.getByLabel('رمز الكوبون').fill(code);
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const row = main.getByRole('row').filter({ hasText: code });
  await expect(row).toContainText('Omar Khaled');
  await expect(row).toContainText('10%');

  await row.getByRole('button', 'خيارات', { exact: true }).tap();
  await row.getByRole('menuitem', 'تعديل', { exact: true }).tap();
  await expect(dialog.getByLabel('نوع الجمهور')).toBeDisabled();
  await dialog.getByLabel('العميل').selectOption({ label: 'Rama Ali (customer1@example.com)' });
  await dialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText('Rama Ali');

  await row.getByRole('button', 'خيارات', { exact: true }).tap();
  await row.getByRole('menuitem', 'حذف', { exact: true }).tap();
  await dialog.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(row).toHaveCount(0);
});
