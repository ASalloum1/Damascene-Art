import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Seeded by backend/database/seeders/CouponSeeder.php: WELCOME10 is a public
// coupon and VIP25 belongs to customer1 (Rama Ali). customer2 is Omar Khaled.
test('an admin issues a VIP coupon to one customer, pauses it and deletes it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const code = `GOLD${String(Date.now()).slice(-8)}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');

  await app.open('/coupons');
  await expect(main.getByRole('heading', 'الكوبونات', { level: 1 })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('row').filter({ hasText: 'WELCOME10' })).toContainText('كل العملاء');
  await expect(main.getByRole('row').filter({ hasText: 'VIP25' })).toContainText('Rama Ali');

  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  await dialog.getByLabel('اسم الكوبون').fill('Gold customer');
  await dialog.getByLabel('رمز الكوبون').fill('welcome10');
  await dialog.getByLabel('نوع الخصم').selectOption({ value: 'fixed' });
  await dialog.getByLabel('قيمة الخصم').fill('30');
  await dialog.getByLabel('نوع الجمهور').selectOption({ value: 'vip' });
  await dialog.getByLabel('العميل').selectOption({ label: 'Omar Khaled (customer2@example.com)' });
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog.getByText('هذا الرمز مستخدم لكوبون آخر')).toBeVisible();

  await dialog.getByLabel('رمز الكوبون').fill(code);
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const row = main.getByRole('row').filter({ hasText: code });
  await expect(row).toContainText('Omar Khaled');
  await expect(row).toContainText('30 $');
  await expect(row).toContainText('فعّال');

  await row.getByRole('button', 'خيارات').tap();
  await row.getByRole('menuitem', 'إيقاف').tap();
  await expect(row).toContainText('متوقف');
  await browser.reload();
  await expect(row).toContainText('متوقف', { timeout: 15_000 });

  await row.getByRole('button', 'خيارات').tap();
  await row.getByRole('menuitem', 'حذف').tap();
  await expect(dialog).toContainText(code);
  await dialog.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(row).toHaveCount(0);
  await browser.reload();
  await expect(main.getByRole('row').filter({ hasText: 'WELCOME10' })).toBeVisible({ timeout: 15_000 });
  await expect(main.getByRole('row').filter({ hasText: code })).toHaveCount(0);
});
