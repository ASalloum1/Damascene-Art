import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('a branch manager confirms shipment and sees the held quantity leave available stock', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tablist', 'أقسام إدارة المنتجات').getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();

  const workspace = main.getByRole('region', 'الأرصدة حسب الصلاحية');
  const trayBalance = workspace.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(trayBalance).toContainText('٣ قطعة');
  await app.screenshot('stock-transfers-branch-desktop');

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await dialog.getByLabel('ابحث عن الصنف بالاسم أو الرقم').fill('Stock Transfer Test Tray');
  await app.screenshot('stock-transfers-product-picker');
  await dialog.getByRole('option', /Stock Transfer Test Tray/).tap();
  await dialog.getByLabel('إلى موقع').selectOption({ label: 'المتجر الإلكتروني' });
  await dialog.getByLabel('الكمية').fill('2');
  await expect(dialog.getByText(/المتاح من Damascene Art Downtown/)).toBeVisible();
  await dialog.getByRole('button', 'إنشاء تحويل').tap();

  const transfer = main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(transfer).toContainText('بانتظار تأكيد المرسل');
  await expect(transfer).toContainText('المتجر الإلكتروني');
  // The approved card (#130): creator in the summary, the three-stop route and the sender's action text.
  await expect(transfer).toContainText('أنشأه');
  await expect(transfer.getByLabel('مسار Stock Transfer Test Tray')).toContainText('هنا الآن');
  await expect(transfer).toContainText('إجراء المرسل الفعلي');
  await navigation.getByRole('button', 'الرئيسية').tap();
  const task = main.getByTestId('dashboard-task-outgoing_transfers_awaiting_dispatch');
  await task.getByRole('button', /Stock Transfer Test Tray/).tap();
  await task.getByRole('button', 'فتح السجل', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(transfer).toBeVisible();
  await transfer.getByRole('button', 'تأكيد إرسال ٢ قطعة').tap();
  await expect(main.getByRole('status')).toContainText('بقيت محجوزة خارج المتاح');
  await expect(transfer).toContainText('بالطريق');
  await expect(trayBalance).toContainText('٣ قطعة');
  await expect(trayBalance).toContainText('٢ قطعة');
  await expect(trayBalance).toContainText('١ قطعة');

  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' })).toBeVisible();

  await app.open('/store/?page=stock-transfers');
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect(main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' })).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('aside')?.getBoundingClientRect();
    return bounds && (bounds.right <= 0 || bounds.left >= window.innerWidth);
  })).toBe(true);
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(transfer).toBeVisible();
  await app.screenshot('stock-transfers-branch-mobile');
});
