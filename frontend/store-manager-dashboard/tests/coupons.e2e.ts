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
  await expect(main.getByRole('listitem').filter({ hasText: 'VIP25' })).toContainText('Rama Ali');

  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  // Each choice is a card whose label takes the click, as a user clicks it.
  await dialog.getByText('خاص بعميل واحد تختاره.').tap();
  await expect(dialog.getByRole('radio', /^VIP/)).toBeChecked();
  await dialog.getByText('Omar Khaled', { exact: true }).tap();
  await expect(dialog.getByRole('radio', /^Omar Khaled/)).toBeChecked();
  await dialog.getByLabel('اسم الكوبون').fill('Loyal customer');
  await dialog.getByLabel('رمز الكوبون').fill('VIP25');
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog.getByText('هذا الرمز مستخدم لكوبون آخر')).toBeVisible();

  await dialog.getByLabel('رمز الكوبون').fill(code);
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const ticket = main.getByRole('listitem').filter({ hasText: code });
  await expect(ticket).toContainText('VIP: Omar Khaled');
  await expect(ticket).toContainText('10%');

  await ticket.getByRole('button', `تعديل ${code}`).tap();
  await expect(dialog.getByRole('radio', /^VIP/)).toBeDisabled();
  await expect(dialog.getByText('لا يتغيّر الجمهور بعد الإنشاء.')).toBeVisible();
  await dialog.getByText('Rama Ali', { exact: true }).tap();
  await expect(dialog.getByRole('radio', /^Rama Ali/)).toBeChecked();
  await dialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(dialog).toHaveCount(0);
  await expect(ticket).toContainText('VIP: Rama Ali');

  // Escape keeps the coupon and gives
  // focus back to the card's trash button.
  const trash = ticket.getByRole('button', `حذف ${code}`);
  const deletion = screen.getByRole('dialog', 'حذف الكوبون');
  const question = deletion.getByText(`حذف الكوبون ${code} نهائياً؟`);
  await trash.tap();
  await expect(question).toBeVisible();
  await expect(deletion.getByRole('button', 'إبقاء الكوبون')).toBeFocused();
  await deletion.getByRole('button', 'إبقاء الكوبون').press('Escape');
  await expect(question).toHaveCount(0);
  await expect(trash).toBeFocused();

  // After a delete the card is gone, so focus moves to the page heading.
  await trash.tap();
  await deletion.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(ticket).toHaveCount(0);
  await expect(main.getByRole('heading', 'الكوبونات', { exact: true })).toBeFocused();
});
