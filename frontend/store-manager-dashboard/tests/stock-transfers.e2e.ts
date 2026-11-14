import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('a branch manager confirms shipment and sees the held quantity leave available stock', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible();
  await main.getByRole('tab', 'تحويلات البضاعة').tap();

  const workspace = main.getByRole('region', 'الأرصدة حسب الصلاحية');
  const mirrorBalance = workspace.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(mirrorBalance).toContainText('٣ قطعة');
  await app.screenshot('stock-transfers-branch-desktop');

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await dialog.getByLabel('ابحث عن المنتج').fill('Mosaic Mirror');
  await dialog.getByLabel('المنتج').selectOption({ label: 'Mosaic Mirror' });
  await dialog.getByLabel('وجهة التحويل').selectOption({ label: 'المتجر الإلكتروني' });
  await dialog.getByLabel('كمية التحويل').fill('2');
  await expect(dialog.getByText(/المتاح في Damascene Art Downtown/)).toBeVisible();
  await dialog.getByRole('button', 'إنشاء تحويل').tap();

  const transfer = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await expect(transfer).toContainText('المتجر الإلكتروني');
  await transfer.getByRole('button', 'تأكيد إرسال ٢ قطعة').tap();
  await expect(main.getByRole('status')).toContainText('بقيت محجوزة خارج المتاح');
  await expect(transfer).toContainText('بالطريق');
  await expect(mirrorBalance).toContainText('٢ قطعة');
  await expect(mirrorBalance).toContainText('١ قطعة');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(transfer).toBeVisible();
  await app.screenshot('stock-transfers-branch-mobile');
});
