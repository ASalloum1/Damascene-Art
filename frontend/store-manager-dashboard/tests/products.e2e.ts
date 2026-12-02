import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Seeded by backend/database/seeders: branch and Online Manager accounts share
// one seeded catalog. This test creates a pending intake, then resolves it as
// the Online Manager through the real login and reviewer page.
test('a branch submits new stock and the Online Manager approves it once', async ({ app, screen, browser }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const product = `E2E Brass Tray ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const mosaicStock = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('cell', /قطعة$/);
  await expect(mosaicStock).toBeVisible();
  const balanceBefore = (await mosaicStock.textContent()).replace('قطعة', '').trim();
  expect(balanceBefore).toMatch(/^[٠-٩]+$/);
  const balance = Number(balanceBefore.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))));
  const balanceAfter = new Intl.NumberFormat('ar-u-nu-arab', { useGrouping: false }).format(balance + 4);
  await main.getByRole('button', 'إضافة صنف جديد').tap();
  const intake = screen.getByRole('dialog');
  const qrOption = intake.getByRole('region', 'رمز QR المشترك للصنف');
  await expect(qrOption).toBeVisible();
  expect(await qrOption.getByRole('checkbox', 'تفعيل بعد الاعتماد').isChecked()).toBe(true);
  await expect(qrOption.getByText('QR-DA-000', { exact: true })).toBeVisible();
  await expect(intake.getByLabel('عدد الملصقات')).toHaveCount(0);
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('نحاس مطروق، حواف محفورة يدويًا');
  await intake.getByLabel('السعر المقترح').fill('240');
  await intake.getByLabel('الكمية الواردة').fill('4');
  await intake.getByLabel('صورة الصنف').setInputFiles('tests/fixtures/product-request.png');
  await intake.getByRole('button', 'إرسال للمراجعة').tap();

  const branchRequest = () => main.getByRole('article').filter({ has: screen.getByRole('heading', product, { exact: true }) });
  await expect(branchRequest().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(branchRequest()).toContainText('كمية واردة: ٤');

  // The account page owns logout; signing in as the next role replaces the
  // current browser session without resetting the shared E2E database.
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات')).toBeVisible({ timeout: 15_000 });
  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'مراجعة طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const reviewCard = () => main.getByRole('article').filter({ has: screen.getByRole('heading', product, { exact: true }) });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(reviewCard()).toContainText('أثر القرار على رصيد الموقع');
  const previewCells = reviewCard().getByRole('table').getByRole('cell');
  await expect(previewCells.nth(0)).toHaveText('٠');
  await expect(previewCells.nth(1)).toHaveText('٤');
  const mosaicId = await browser.evaluate(() => Array.from(document.querySelector('select[aria-label^="بطاقة الربط"]').options).find((option) => option.text.includes('Mosaic Mirror')).value);
  await reviewCard().getByLabel(/بطاقة الربط/).selectOption({ value: mosaicId });
  await expect(reviewCard()).toContainText('عند الربط بالبطاقة المختارة');
  await expect(previewCells.nth(0)).toHaveText(balanceBefore);
  await expect(previewCells.nth(1)).toHaveText(balanceAfter);
  await browser.evaluate(() => document.querySelector('section[aria-label^="أثر القرار"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('reviewCard-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => document.querySelector('aside[aria-label="القائمة الجانبية"]')?.getBoundingClientRect().right ?? 0)).toBeLessThanOrEqual(0);
  await browser.evaluate(() => document.querySelector('section[aria-label^="أثر القرار"]')?.scrollIntoView({ block: 'center' }));
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
  const panelFits = await browser.evaluate(() => { const panel = document.querySelector('section[aria-label^="أثر القرار"]'); return panel.scrollWidth <= panel.clientWidth; });
  expect(panelFits).toBe(true);
  await app.screenshot('reviewCard-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await reviewCard().getByLabel(/بطاقة الربط/).selectOption({ index: 0 });
  await reviewCard().getByLabel(/السعر المعتمد/).fill('260');
  await reviewCard().getByRole('button', 'اعتماد الإضافة').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(reviewCard()).toContainText('حسمه');
  await expect(reviewCard()).toContainText('٠ ← ٤');
});

test('a branch chooses an existing photo card and requests a stock addition', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  const transferModuleRequested = () => browser.evaluate(() => performance
    .getEntriesByType('resource')
    .some((entry) => entry.name.includes('/src/pages/StockTransfersPage.jsx')));
  await expect.poll(transferModuleRequested).toBe(false);
  const transferTab = main.getByRole('button', 'تحويلات البضاعة');
  await transferTab.tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect.poll(transferModuleRequested).toBe(true);
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('aria-current') === 'page'
    && document.activeElement?.textContent?.includes('تحويلات البضاعة'))).toBe(true);
  await main.getByRole('button', 'المنتجات').tap();
  await main.getByRole('button', 'إضافة بضاعة لصنف موجود').tap();
  await main.getByLabel('البحث عن صنف').fill('Mosaic Mirror');
  const card = main.getByRole('button', 'إضافة دفعة Mosaic Mirror');
  await expect(card).toBeVisible();
  await app.screenshot('existing-intake-picker-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('aside')?.getBoundingClientRect();
    return bounds && (bounds.right <= 0 || bounds.left >= window.innerWidth);
  })).toBe(true);
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('existing-intake-picker-mobile');
  await card.tap();
  const dialog = screen.getByRole('dialog', 'إضافة بضاعة واردة');
  await expect(dialog).toContainText('Mosaic Mirror');
  await dialog.getByLabel('الكمية الواردة').fill('2');
  await dialog.getByRole('button', 'إرسال للمراجعة').tap();
  const request = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' });
  await expect(request).toContainText('كمية واردة: ٢');
  await expect(request).toContainText('بانتظار المراجعة');
});

test('a manager selects approved product QR labels and downloads a print PDF', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.reload();
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'Product management', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser.locator('[data-auth-theme="dark"][lang="en"][dir="ltr"]')).toBeVisible();

  const selectLabel = main.getByRole('button', 'Select QR label for Mosaic Mirror');
  await expect(selectLabel).toBeVisible();
  await selectLabel.tap();
  const selection = main.getByRole('region', 'QR label selection');
  await expect(selection).toContainText('1 selected');
  await selection.getByRole('button', 'Review and print (1)').tap();

  const dialog = screen.getByRole('dialog', 'Print product QR labels');
  const dialogTheme = await browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).backgroundColor);
  expect(dialogTheme).toBe('rgb(37, 43, 74)');
  await expect(dialog.getByLabel('Label format')).toBeVisible();
  await dialog.getByLabel('Label format').selectOption({ value: 'thermal' });
  const quantity = dialog.getByLabel('Labels');
  await quantity.fill('2');
  await expect(quantity).toHaveValue('2');
  const download = await browser.waitForDownload(
    () => dialog.getByRole('button', 'Download print PDF').tap(),
  );
  expect(download.suggestedFilename).toBe('damascene-art-qr-labels-thermal.pdf');
  await expect(screen.getByText('QR labels are ready.', { exact: true })).toBeVisible();

  await dialog.getByLabel('Label format').selectOption({ value: 'a4' });
  const a4Download = await browser.waitForDownload(
    () => dialog.getByRole('button', 'Download print PDF').tap(),
  );
  expect(a4Download.suggestedFilename).toBe('damascene-art-qr-labels-a4.pdf');

  await dialog.getByRole('button', 'Print').tap();
  await expect(browser.locator('iframe[title="QR label print preview"]')).toBeAttached();
});
