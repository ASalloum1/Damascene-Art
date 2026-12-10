import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('branch grouping has one navigation bar and opens My Requests directly', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/products');
  const tabs = main.getByRole('tablist', 'أقسام إدارة المنتجات');
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(main.getByRole('navigation', 'إدارة المنتجات')).toHaveCount(0);
  await tabs.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await expect(browser).toHaveURL(/tab=requests/);
  await expect(main.getByRole('heading', 'طلباتي المرسلة')).toBeVisible();
  await expect(main.getByRole('heading', 'بطاقات الأصناف')).toHaveCount(0);
  await app.screenshot('spec127-products-one-tab-bar');

  await app.open('/store/reports?tab=treasury');
  await expect(main.getByRole('tab')).toHaveCount(3);
  await expect(main.getByRole('tab', 'الخزينة', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByRole('tab', 'كشف الخزينة')).toHaveCount(0);
  await app.screenshot('spec127-reports-one-tab-bar');
});

test('daily log retains separate actual incoming and outgoing columns and summary', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  await browser.route('**/api/store-manager/daily-log**', async (route) => {
    await route.fulfill({ status: 200, json: { data: { date: '2026-12-03', movements: [
      { id: 'sale-1', type: 'pos_sale', direction: 'out', quantity_delta: -2, product_name: 'Mosaic Mirror', reference: 'SALE-1', occurred_at: '2026-12-03T09:00:00+03:00' },
      { id: 'receipt-1', type: 'transfer_in', direction: 'in', quantity_delta: 4, product_name: 'Mosaic Mirror', reference: 'TR-1', occurred_at: '2026-12-03T10:00:00+03:00' },
    ] } } });
  });
  await app.open('/store/daily-log');
  const main = screen.getByRole('main');
  await expect(main.getByRole('columnheader', 'الوارد الفعلي')).toBeVisible();
  await expect(main.getByRole('columnheader', 'الصادر الفعلي')).toBeVisible();
  await expect(main.getByLabel('ملخص حركة اليوم')).toHaveText('مبيعات: 2، وارد: 4، صادر: 2');
  const sale = main.getByRole('row').filter({ hasText: 'SALE-1' });
  await expect(sale.getByRole('cell').nth(3)).toHaveText('0');
  await expect(sale.getByRole('cell').nth(4)).toHaveText('2');
  await app.screenshot('spec127-daily-log-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('aside')?.getBoundingClientRect();
    return !!bounds && (bounds.right <= 0 || bounds.left >= window.innerWidth);
  })).toBe(true);
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('spec127-daily-log-mobile');
});

test('online coupons use the existing table and add-edit popup pattern', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  await app.open('/store/coupons');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'الكوبونات', { exact: true })).toBeVisible();
  await expect(main.getByLabel('اسم الكوبون')).toHaveCount(0);
  await main.getByRole('button', 'إضافة كوبون جديد').tap();
  const dialog = screen.getByRole('dialog');
  const expectEstablishedBackdrop = () => expect.poll(() => browser.evaluate(() => {
    const backdrop = document.querySelector('[role="dialog"]')?.parentElement;
    return backdrop ? getComputedStyle(backdrop).backgroundColor : '';
  })).toBe('rgba(26, 31, 58, 0.45)');
  await expectEstablishedBackdrop();
  const code = `DESIGN${Date.now()}`;
  await dialog.getByLabel('اسم الكوبون').fill('Design pattern coupon');
  await dialog.getByLabel('رمز الكوبون').fill(code);
  await app.screenshot('spec127-coupon-popup-desktop');
  await dialog.getByRole('button', 'إنشاء الكوبون').tap();
  await expect(dialog).toHaveCount(0);
  const row = main.getByRole('row').filter({ hasText: code });
  await expect(row).toContainText('10%');
  await row.getByRole('button', 'خيارات', { exact: true }).tap();
  await row.getByRole('menuitem', 'تعديل', { exact: true }).tap();
  await dialog.getByLabel('قيمة الخصم').fill('15');
  await dialog.getByRole('button', 'حفظ التعديلات').tap();
  await expect(row).toContainText('15%');
  await row.getByRole('button', 'خيارات', { exact: true }).tap();
  await row.getByRole('menuitem', 'إيقاف', { exact: true }).tap();
  await expect(row).toContainText('متوقف');
  await browser.setViewport({ width: 390, height: 844 });
  await row.getByRole('button', 'خيارات', { exact: true }).tap();
  await row.getByRole('menuitem', 'تعديل', { exact: true }).tap();
  await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expectEstablishedBackdrop();
  await app.screenshot('spec127-coupon-popup-mobile');
  await dialog.getByRole('button', 'إلغاء', { exact: true }).tap();
  await browser.setViewport({ width: 1280, height: 720 });
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByLabel('اللغة').selectOption({ value: 'en' });
  await screen.getByLabel('Appearance').selectOption({ value: 'dark' });
  await screen.getByRole('button', 'Account menu').tap();
  await row.getByRole('button', 'Options', { exact: true }).tap();
  await row.getByRole('menuitem', 'Edit', { exact: true }).tap();
  await expect(dialog.getByRole('heading', 'Edit coupon')).toBeVisible();
  await expect(dialog).toHaveAttribute('dir', 'ltr');
  await expect.poll(() => browser.evaluate(() => document.documentElement.dir)).toBe('ltr');
  await expectEstablishedBackdrop();
  await app.screenshot('spec127-coupon-popup-english-dark');
  await dialog.getByRole('button', 'Cancel', { exact: true }).tap();
  await row.getByRole('button', 'Options', { exact: true }).tap();
  await row.getByRole('menuitem', 'Delete', { exact: true }).tap();
  await dialog.getByRole('button', 'Delete', { exact: true }).tap();
  await expect(row).toHaveCount(0);
  await browser.route('**/api/online-manager/coupons', async (route) => {
    await route.fulfill({ status: 200, json: { data: { coupons: [] } } });
  });
  await app.open('/store/coupons');
  await expect(main.getByRole('heading', 'No coupons available.')).toBeVisible();
  await expect(main.getByText('Add a coupon to get started.')).toBeVisible();
  await app.open('/store/reports');
  await expect(main.getByLabel('Record type')).toBeVisible();
  await main.getByLabel('Record type').selectOption({ label: 'Returns' });
  await expect(browser).toHaveURL(/section=returns/);
  await screen.getByRole('button', 'Account menu').tap();
  await screen.getByLabel('Language').selectOption({ value: 'ar' });
  await screen.getByLabel('المظهر').selectOption({ value: 'system' });
  await screen.getByRole('button', 'قائمة الحساب').tap();
});

for (const role of ['store-manager', 'online-manager']) {
  test(`${role} English mobile home keeps the closed sidebar offscreen`, { session: role }, async ({ app, browser, screen }) => {
    await app.open('/store/');
    const home = screen.getByTestId('daily-workbench');
    await expect(home).toBeVisible();
    const state = await browser.evaluate(() => {
      const root = document.querySelector('[data-testid="daily-workbench"]');
      return { dir: root?.getAttribute('dir'), theme: root?.getAttribute('data-theme') };
    });
    if (state.dir !== 'ltr') await home.getByTestId('workbench-lang-toggle').tap();
    if (state.theme !== 'dark') await home.getByTestId('workbench-theme-toggle').tap();
    await browser.setViewport({ width: 390, height: 844 });
    const sidebarOffscreen = () => browser.evaluate(() => {
      const bounds = document.querySelector('aside')?.getBoundingClientRect();
      return !!bounds && (bounds.right <= 0 || bounds.left >= innerWidth);
    });
    await expect.poll(sidebarOffscreen).toBe(true);
    const menu = screen.getByRole('button', 'Open menu', { exact: true });
    await menu.tap();
    await expect.poll(sidebarOffscreen).toBe(false);
    await screen.getByRole('navigation', 'Main navigation').getByRole('button', 'Home', { exact: true }).tap();
    await expect.poll(sidebarOffscreen).toBe(true);
    await expect.poll(() => browser.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await app.screenshot(`${role}-settled-en-dark-mobile`);
    await home.getByTestId('open-treasury-popup').tap();
    await expect(screen.getByTestId('centered-popup-dialog')).toBeVisible();
    await app.screenshot(`${role}-treasury-en-dark-mobile`);
    await browser.setViewport({ width: 1280, height: 720 });
  });
}
