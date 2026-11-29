import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('an admin sends warehouse stock and sees it held outside available stock', async ({ app, browser, screen }) => {
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await screen.getByLabel('البريد الإلكتروني').fill(admin.username);
  await screen.getByLabel('كلمة المرور').fill(admin.password);
  await screen.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'لوحة الإدارة', { level: 1 })).toBeVisible({ timeout: 15_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'تحويلات البضاعة').tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 1 })).toBeVisible();

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await dialog.getByLabel('مصدر التحويل').selectOption({ label: 'المستودع المركزي' });
  await dialog.getByLabel('وجهة التحويل').selectOption({ label: 'Damascene Art Downtown' });
  await dialog.getByLabel('المنتج').selectOption({ label: 'Mosaic Mirror' });
  await dialog.getByLabel('كمية التحويل').fill('1');
  await expect(dialog.getByText('المتاح في المستودع المركزي: ٧ قطعة')).toBeVisible();
  await dialog.getByRole('button', 'إنشاء تحويل').tap();

  const transfer = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await transfer.getByRole('button', 'تأكيد إرسال ١ قطعة').tap();
  await expect(transfer).toContainText('بالطريق');

  await main.getByText('عرض أرصدة المواقع').click();
  const warehouseRow = main.getByRole('row').filter({ hasText: 'المستودع المركزي' }).filter({ hasText: 'Mosaic Mirror' });
  await expect(warehouseRow).toContainText('٧ قطعة');
  await expect(warehouseRow).toContainText('١ قطعة');
  await expect(warehouseRow).toContainText('٦ قطعة');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('stock-transfers-admin-mobile');
});
