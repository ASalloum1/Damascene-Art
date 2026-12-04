import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function closeMobileDrawerIfOpen(browser, navigation, activeItem) {
  const isOpen = await browser.evaluate(() => {
    const drawer = document.querySelector('aside');
    if (!drawer) return false;
    const bounds = drawer.getBoundingClientRect();
    return bounds.right > 0 && bounds.left < window.innerWidth && getComputedStyle(drawer).visibility !== 'hidden';
  });
  if (isOpen) await navigation.getByRole('button', activeItem).tap();
  await expect.poll(() => browser.evaluate(() => {
    const drawer = document.querySelector('aside');
    if (!drawer) return true;
    const bounds = drawer.getBoundingClientRect();
    return bounds.right <= 0 || bounds.left >= window.innerWidth || getComputedStyle(drawer).visibility === 'hidden';
  })).toBe(true);
}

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
  expect(balanceBefore).toMatch(/^[0-9]+$/);
  const balance = Number(balanceBefore);
  const balanceAfter = String(balance + 4);
  await main.getByRole('button', 'إضافة صنف جديد').tap();
  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('نحاس مطروق، حواف محفورة يدويًا');
  await intake.getByLabel('السعر المقترح').fill('240');
  await intake.getByLabel('الكمية الواردة').fill('4');
  await intake.getByLabel('صورة الصنف').setInputFiles('tests/fixtures/product-request.png');
  await app.screenshot('new-product-request-modal-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await closeMobileDrawerIfOpen(browser, navigation, 'إدارة المنتجات');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await browser.evaluate(() => {
    const bounds = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
    return Boolean(bounds && bounds.width <= window.innerWidth);
  })).toBe(true);
  await app.screenshot('new-product-request-modal-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await intake.getByRole('button', 'إرسال للمراجعة').tap();

  const branchRequest = () => main.getByRole('article').filter({ has: screen.getByRole('heading', product, { exact: true }) });
  await expect(branchRequest().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(branchRequest()).toContainText('الكمية المطلوبة: 4');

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
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = () => screen.getByRole('dialog', /مراجعة الطلب/);
  await expect(reviewDialog().getByRole('region', /أثر القرار/)).toContainText('أثر القرار على رصيد الموقع');
  const previewCells = reviewDialog().getByRole('table').getByRole('cell');
  await expect(previewCells.nth(0)).toHaveText('0');
  await expect(previewCells.nth(1)).toHaveText('4');
  const mosaicId = await browser.evaluate(({ requestName }) => {
    const request = Array.from(document.querySelectorAll('[role="dialog"] article')).find((article) => article.querySelector('h2')?.textContent === requestName);
    const select = request?.querySelector('select[aria-label^="ربط ببطاقة موجودة"]');
    if (!select) throw new Error(`The review card for ${requestName} has no link selector.`);
    const option = Array.from(select.options).find((candidate) => candidate.text.includes('Mosaic Mirror'));
    if (!option) throw new Error('Mosaic Mirror is not an available link target.');
    return option.value;
  }, { requestName: product });
  await reviewDialog().getByLabel(/ربط ببطاقة موجودة/).selectOption({ value: mosaicId });
  await expect(reviewDialog()).toContainText('عند الربط بالبطاقة المختارة');
  await expect(previewCells.nth(0)).toHaveText(balanceBefore);
  await expect(previewCells.nth(1)).toHaveText(balanceAfter);
  await browser.evaluate(() => document.querySelector('[role="dialog"] section[aria-label^="أثر القرار"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('reviewCard-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const drawer = document.querySelector('aside[aria-label="القائمة الجانبية"]');
    return !drawer || drawer.getBoundingClientRect().right <= 0 || drawer.getBoundingClientRect().left >= window.innerWidth;
  })).toBe(true);
  await browser.evaluate(() => document.querySelector('[role="dialog"] section[aria-label^="أثر القرار"]')?.scrollIntoView({ block: 'center' }));
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
  const panelFits = await browser.evaluate(() => { const panel = document.querySelector('[role="dialog"] section[aria-label^="أثر القرار"]'); return panel.scrollWidth <= panel.clientWidth; });
  expect(panelFits).toBe(true);
  await app.screenshot('reviewCard-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await browser.setViewport({ width: 1280, height: 720 });
  await reviewDialog().getByLabel(/ربط ببطاقة موجودة/).selectOption({ index: 0 });
  await reviewDialog().getByLabel(/السعر المعتمد/).fill('260');
  await reviewDialog().getByRole('button', 'اعتماد الإضافة').tap();
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  await expect(reviewDialog()).toContainText('حسمه');
  await expect(reviewDialog()).toContainText('0 ← 4');
});

test('a branch chooses an existing photo card and requests a stock addition', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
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
  await app.screenshot('existing-intake-modal-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.screenshot('existing-intake-modal-ar-light-desktop');
  await dialog.getByRole('button', 'إرسال للمراجعة').tap();
  const request = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' })
    .filter({ hasText: 'الكمية المطلوبة: 2 قطعة' }).filter({ hasText: 'طلب إضافة بضاعة' });
  await expect(request).toContainText('الكمية المطلوبة: 2');
  await expect(request).toContainText('بانتظار المراجعة');
  await expect(request.getByRole('button', /عرض التفاصيل/)).toBeVisible();
  await request.getByRole('button', /عرض التفاصيل/).tap();
  const requestDetails = screen.getByRole('dialog', /تفاصيل الطلب/);
  await expect(requestDetails).toContainText('Mosaic Mirror');
  await expect(requestDetails).toContainText('الكمية المطلوبة: 2 قطعة');
  await requestDetails.getByRole('button', 'إغلاق').tap();
});
