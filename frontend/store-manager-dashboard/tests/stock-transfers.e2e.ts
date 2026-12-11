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
  await expect(trayBalance).toContainText('3 قطعة');
  await app.screenshot('stock-transfers-branch-desktop');

  await main.getByRole('button', 'نقل بضاعة').tap();
  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await dialog.getByLabel('ابحث عن الصنف بالاسم أو الرقم').fill('Stock Transfer Test Tray');
  // #162: the list shows the DA- product code, as the approved window does.
  await expect(dialog.getByRole('option', /Stock Transfer Test Tray/)).toContainText(/DA-\d{3}/);
  await app.screenshot('stock-transfers-product-picker');
  await dialog.getByRole('option', /Stock Transfer Test Tray/).tap();
  await expect(dialog).toContainText(/DA-\d{3}/);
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
  await transfer.getByRole('button', 'تأكيد إرسال 2 قطعة').tap();
  await expect(main.getByRole('status')).toContainText('بقيت محجوزة خارج المتاح');
  await expect(transfer).toContainText('بالطريق');
  await expect(trayBalance).toContainText('3 قطعة');
  await expect(trayBalance).toContainText('2 قطعة');
  await expect(trayBalance).toContainText('1 قطعة');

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

  // #157: the tab follows the English preference, left to right, with 0–9 digits.
  await browser.evaluate(() => localStorage.setItem('damascene.auth.staff.language.v1', 'en'));
  await app.open('/store/?page=products&tab=transfers');
  await expect(main.getByRole('heading', 'Stock Transfers', { level: 2 })).toBeVisible({ timeout: 15_000 });
  const englishTransfer = main.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(englishTransfer).toContainText('In Transit');
  await expect(englishTransfer).toContainText('Qty: 2 pcs');
  await expect(englishTransfer.getByLabel('Route for Stock Transfer Test Tray')).toBeVisible();
  await expect(await browser.evaluate(() => getComputedStyle(document.querySelector('section[aria-labelledby="transfers-heading"]')).direction)).toBe('ltr');
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('stock-transfers-branch-mobile-en');
});

// #162 (B162-09, #86 at 24c50983): «نقل بضاعة» from a product's details opens the window with that product chosen.
test('a branch manager opens the transfer window for a product from its inventory details', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/?page=products&tab=inventory');
  const main = screen.getByRole('main');
  await main.getByLabel('بحث في أرصدة الأصناف').fill('Stock Transfer Test Tray');
  await main.getByRole('button', /^Stock Transfer Test Tray/).tap();
  await screen.getByRole('dialog').getByRole('button', 'نقل بضاعة').tap();

  const dialog = screen.getByRole('dialog', 'نقل بضاعة');
  await expect(dialog.getByRole('region', 'أرصدة الصنف المختار')).toContainText('Stock Transfer Test Tray', { timeout: 15_000 });
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
});
