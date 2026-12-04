import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

test('an admin reviews a branch request and directly adds a product into the warehouse', { session: 'admin' }, async ({ app, screen, browser }) => {
  const pendingProduct = 'E2E Pending Brass Tray';
  const product = `E2E Warehouse Card ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('heading', 'طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^طلبات تعديل البطاقة/).tap();
  await expect(main.getByText('لا توجد طلبات في هذا القسم')).toBeVisible();
  await main.getByRole('button', /^طلبات الإضافة/).tap();

  const pendingRequest = () => main.getByRole('article').filter({ hasText: pendingProduct });
  await expect(pendingRequest().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(pendingRequest()).toContainText('الكمية المطلوبة: 3');
  await expect(pendingRequest()).toContainText('أثر القرار على رصيد الموقع');
  await expect(pendingRequest().getByRole('table')).toContainText('3');
  const mosaicId = await browser.evaluate(() => Array.from(document.querySelector('select[aria-label^="بطاقة الربط"]').options).find((option) => option.text.includes('Mosaic Mirror')).value);
  await pendingRequest().getByLabel(/بطاقة الربط/).selectOption({ value: mosaicId });
  await expect(pendingRequest()).toContainText('عند الربط بالبطاقة المختارة');
  await expect(pendingRequest().getByRole('table')).toBeVisible();
  await expect(pendingRequest().getByRole('table')).toContainText('3');
  await expect(pendingRequest().getByRole('table')).toContainText('6');
  await browser.evaluate(() => document.querySelector('section[aria-label^="أثر القرار"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('pendingRequest-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const bounds = document.querySelector('nav[class*="sidebar"]')?.getBoundingClientRect();
    return !bounds || bounds.right <= 0 || bounds.left >= window.innerWidth;
  })).toBe(true);
  await browser.evaluate(() => document.querySelector('section[aria-label^="أثر القرار"]')?.scrollIntoView({ block: 'center' }));
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
  const panelFits = await browser.evaluate(() => { const panel = document.querySelector('section[aria-label^="أثر القرار"]'); return panel.scrollWidth <= panel.clientWidth; });
  expect(panelFits).toBe(true);
  await app.screenshot('pendingRequest-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await pendingRequest().getByRole('button', 'ربط بالبطاقة المختارة').tap();
  await expect(pendingRequest().getByText('تم الربط')).toBeVisible({ timeout: 10_000 });
  await expect(pendingRequest()).toContainText('حسمه Admin User');
  await expect(pendingRequest()).toContainText('3 ← 6');

  await main.getByRole('button', 'إضافة مباشرة').tap();
  const dialog = screen.getByRole('dialog');
  await dialog.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي · مستودع' });
  await dialog.getByLabel('نوع البطاقة').selectOption({ label: 'بطاقة جديدة' });
  await dialog.getByLabel('اسم الصنف').fill(product);
  await dialog.getByLabel('السعر المعتمد').fill('315');
  await dialog.getByLabel('المادة والمواصفات').fill('نحاس دمشقي، قطعة اختبار للمستودع');
  await dialog.getByLabel('صورة البطاقة').setInputFiles('tests/fixtures/product-request.png');
  await dialog.getByLabel('الكمية').fill('6');
  await dialog.getByRole('button', 'إضافة واعتماد').tap();

  const directRequest = () => main.getByRole('article').filter({ hasText: product });
  await expect(directRequest().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(directRequest()).toContainText('المستودع المركزي');
  await expect(directRequest()).toContainText('حسمه Admin User');

  await main.getByRole('button', /^طلبات التعبئة/).tap();
  const restockRequest = () => main.getByRole('article').filter({ hasText: 'RR-000001' });
  await expect(restockRequest()).toContainText('Mosaic Mirror');
  await expect(restockRequest()).toContainText('تقدير المدير');
  await expect(restockRequest()).toContainText('الرصيد الحالي');
  await expect(restockRequest().getByRole('img', 'Mosaic Mirror')).toBeVisible();
  await expect(restockRequest().getByRole('button', 'مقارنة الفروع')).toBeVisible();
  await expect(restockRequest().getByRole('button', 'بانتظار الشراء')).toBeVisible();
  await restockRequest().getByRole('button', 'مقارنة الفروع').tap();
  const comparison = restockRequest().getByRole('region', 'مقارنة الفروع');
  await expect(comparison.getByRole('table')).toBeVisible();
  await expect(comparison.getByRole('button', 'آخر 30 يوماً')).toHaveAttribute('aria-pressed', 'true');
  await comparison.getByRole('button', 'آخر 7 أيام').tap();
  await expect(comparison.getByRole('button', 'آخر 7 أيام')).toHaveAttribute('aria-pressed', 'true');
  await restockRequest().getByRole('button', 'إغلاق دون تلبية').tap();
  await expect(comparison).toHaveCount(0);
  await expect(restockRequest().getByLabel('سبب الإغلاق، اختياري')).toBeVisible();
  await restockRequest().getByRole('button', 'إلغاء').tap();

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    window.location.reload();
  });
  await expect(screen.getByRole('tab', 'Review Requests', { exact: true })).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('tab', 'Review Requests', { exact: true }).tap();
  await expect(main.getByRole('heading', 'Product requests', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', /^Restock requests/).tap();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  await expect(restockRequest().getByRole('button', 'Compare branches')).toBeVisible();
  await restockRequest().getByRole('button', 'Compare branches').tap();
  const englishComparison = restockRequest().getByRole('region', 'Branch comparison');
  await expect(englishComparison.getByRole('table')).toContainText('Available now');
  await expect(englishComparison.getByRole('button', 'Last 30 days')).toHaveAttribute('aria-pressed', 'true');
  const requesterRow = englishComparison.getByRole('row').filter({ hasText: 'Requester' });
  await expect(requesterRow.getByRole('button')).toHaveCount(0);
  await app.screenshot('restock-comparison-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const mobileWidths = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(mobileWidths.scrollWidth).toBeLessThanOrEqual(mobileWidths.width);
  expect(await browser.evaluate(() => {
    const panel = document.querySelector('[aria-label="Branch comparison"]');
    return panel.scrollWidth <= panel.clientWidth;
  })).toBe(true);
  await app.screenshot('restock-comparison-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await englishComparison.getByRole('button', 'Transfer from here').first().tap();
  const transferQuantity = restockRequest().getByLabel('Transfer quantity');
  const prefills = await browser.evaluate(() => {
    const input = document.querySelector('input[aria-label="Transfer quantity"]');
    return { value: Number(input.value), max: Number(input.max) };
  });
  expect(prefills.value).toBeGreaterThan(0);
  expect(prefills.value).toBeLessThanOrEqual(prefills.max);
  await restockRequest().getByRole('button', 'Create linked transfer').tap();
  await expect(restockRequest().getByRole('status')).toContainText('created');
  await expect(restockRequest()).toContainText('Awaiting sender');
  await expect(restockRequest()).toContainText('Transfer created');
  await restockRequest().getByRole('button', 'Close unfulfilled').tap();
  await expect(englishComparison).toHaveCount(0);
  await expect(restockRequest().getByLabel('Close reason, optional')).toBeVisible();
  await restockRequest().getByRole('button', 'Cancel').tap();
});
