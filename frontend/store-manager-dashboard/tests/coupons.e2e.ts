import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { chooseCouponCustomer, couponAction, couponRow } from '../../tests/support/couponsPage.mjs';

// Seeded by backend/database/seeders/CouponSeeder.php: VIP25 belongs to
// customer1 (Rama Ali). customer2 is Omar Khaled.
test('an online manager issues a VIP coupon to one customer and moves it to another', { session: 'online-manager' }, async ({ app, screen }) => {
  const code = `LOYAL${String(Date.now()).slice(-8)}`;
  const main = screen.getByRole('main');
  const dialog = screen.getByRole('dialog');

  await app.open('/store/coupons');
  await expect(main.getByRole('heading', 'الكوبونات', { exact: true })).toBeVisible();
  await expect(couponRow(main, 'VIP25')).toContainText('Rama Ali');

  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  await dialog.getByRole('radio', /^VIP/).tap();
  await expect(dialog.getByRole('radio', /^VIP/)).toBeChecked();
  await chooseCouponCustomer(screen, dialog, 'Omar Khaled');
  await dialog.getByLabel('اسم الكوبون').fill('Loyal customer');
  await dialog.getByLabel('رمز الكوبون').fill('VIP25');
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  await expect(dialog.getByText('هذا الرمز مستخدم لكوبون آخر')).toBeVisible();

  await dialog.getByLabel('رمز الكوبون').fill(code);
  await dialog.getByRole('button', 'إضافة الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const row = couponRow(main, code);
  await expect(row).toContainText('Omar Khaled');
  await expect(row).toContainText('10%');

  await row.getByRole('button', `تعديل ${code}`).tap();
  await expect(dialog.getByRole('radio', /^VIP/)).toBeDisabled();
  await expect(dialog.getByText('لا يتغيّر الجمهور بعد الإنشاء.')).toBeVisible();
  await chooseCouponCustomer(screen, dialog, 'Rama Ali');
  await dialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText('Rama Ali');

  // The question starts on the safe answer. Escape keeps the coupon and gives the focus back to the row.
  const question = screen.getByRole('dialog', 'حذف الكوبون');
  await couponAction(screen, row, 'حذف');
  await expect(question).toContainText(`سيُحذف الكوبون ${code} نهائياً`);
  await expect(question.getByRole('button', 'إبقاء الكوبون')).toBeFocused();
  await question.getByRole('button', 'إبقاء الكوبون').press('Escape');
  await expect(question).toHaveCount(0);
  await expect(row.getByRole('button', `إجراءات ${code}`)).toBeFocused();

  // After a delete the row is gone, so focus moves to the page heading.
  await couponAction(screen, row, 'حذف');
  await question.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(row).toHaveCount(0);
  await expect(main.getByRole('heading', 'الكوبونات', { exact: true })).toBeFocused();
});
