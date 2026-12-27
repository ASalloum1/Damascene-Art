import { checkProposedCard } from '../../tests/support/productReview.ts';
import { asksBeforeUnload } from '../../tests/support/unsavedText.mjs';
import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { browserApi, switchStaff } from './support/staffSignIn';

const hasArabicDigits = (browser) => browser.evaluate(() => /[\u0660-\u0669\u06F0-\u06F9]/.test(document.body.innerText));

test('a branch manager submits a multi-item restock with an optional manager estimate', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
    window.location.reload();
  });

  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await expect(main.getByRole('tab', 'المخزون', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await expect(main.getByRole('button', /منتجات الموقع/)).toHaveAttribute('aria-pressed', 'true');
  const lowStockMetric = main.getByRole('button', /^مخزون منخفض/);
  const outOfStockMetric = main.getByRole('button', /نافد المخزون/);
  await expect(lowStockMetric).toBeVisible();
  await expect(outOfStockMetric).toBeVisible();
  const stockPanel = main.getByRole('region', 'أرصدة المنتجات');
  await expect(stockPanel.getByRole('table')).toBeVisible();
  await expect(stockPanel.getByRole('heading', /^أرصدة /, { level: 2 })).toBeVisible();
  // What counts as low waits behind the «i» (#404).
  await stockPanel.getByRole('button', 'متى يُعدّ المخزون منخفضاً').tap();
  await expect(screen.getByRole('dialog')).toContainText('5 قطع أو أقل');
  await browser.keyboard.press('Escape');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('no-such-product');
  await expect(stockPanel).toContainText('لا توجد منتجات مطابقة للبحث');
  await stockPanel.getByRole('table').getByRole('button', 'مسح البحث').tap();
  await expect(stockPanel).not.toContainText('لا توجد منتجات مطابقة للبحث');
  // #86: the code under the name is derived from the id like the QR label, and is searchable.
  const catalog = await browserApi(browser, '/api/store-manager/products');
  const codeFor = (name) => `DA-${String(catalog.payload.data.products.find((item) => item.name === name).id).padStart(3, '0')}`;
  // A shared card with no site row is still in the catalog, but absent from inventory.
  const nonSite = catalog.payload.data.products.find((item) => item.has_site_balance === false);
  expect(nonSite).toBeTruthy();
  await main.getByLabel('بحث في أرصدة المنتجات').fill(codeFor(nonSite.name));
  await expect(stockPanel).toContainText('لا توجد منتجات مطابقة للبحث');
  const trayCode = codeFor('Stock Transfer Test Tray');
  for (const term of [trayCode, trayCode.toLowerCase(), `QR-${trayCode}`]) {
    await main.getByLabel('بحث في أرصدة المنتجات').fill(term);
    await expect(stockPanel.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' })).toContainText(trayCode);
    await expect(stockPanel.getByRole('row').filter({ hasText: 'Mosaic Mirror' })).toHaveCount(0);
  }
  await main.getByLabel('بحث في أرصدة المنتجات').fill('');
  // The name opens the approved details window; a branch sees only its own balance.
  await stockPanel.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' }).getByRole('button', /^Stock Transfer Test Tray/).tap();
  const details = screen.getByRole('dialog', 'Stock Transfer Test Tray');
  await expect(details).toContainText(trayCode);
  await expect(details).toContainText('رصيد الفرع');
  await expect(details).not.toContainText('المستودع المركزي');
  await expect(details.getByRole('button', 'طلب تعديل')).toBeVisible();
  await details.getByRole('button', 'إغلاق').tap();
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('inventory-metrics-table-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('inventory-metrics-table-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await lowStockMetric.tap();
  await expect(lowStockMetric).toHaveAttribute('aria-pressed', 'true');
  await outOfStockMetric.tap();
  await expect(outOfStockMetric).toHaveAttribute('aria-pressed', 'true');
  await stockPanel.getByRole('button', /^Fulfillment Test Bowl/).tap();
  const zeroDetails = screen.getByRole('dialog', 'Fulfillment Test Bowl');
  await expect(zeroDetails.getByRole('button', 'نقل بضاعة')).toBeDisabled();
  await expect(zeroDetails.getByText('لا رصيد في هذا الموقع')).toBeVisible();
  await expect(zeroDetails.getByRole('button', 'طلب تعبئة')).toBeEnabled();
  await zeroDetails.getByRole('button', 'إغلاق').tap();
  await main.getByRole('button', /منتجات الموقع/).tap();
  await expect(main.getByRole('button', /منتجات الموقع/)).toHaveAttribute('aria-pressed', 'true');
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  const mirror = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await mirror.getByRole('button', 'إضافة للطلب').tap();
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Stock Transfer Test Tray');
  const tray = main.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' });
  await tray.getByRole('button', 'إضافة للطلب').tap();
  const selection = main.getByRole('region', 'شريط طلب التعبئة');
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('[aria-label="شريط طلب التعبئة"]')).position)).toBe('static');
  const clearSelection = selection.getByRole('button', 'إلغاء تحديد الكل');
  await expect(clearSelection).toBeVisible();
  await clearSelection.focus();
  await clearSelection.press('Enter');
  await expect(selection).toHaveCount(0);
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  await expect(main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب')).toBeVisible();
  await mirror.getByRole('button', 'إضافة للطلب').tap();
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Stock Transfer Test Tray');
  await tray.getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (2)').tap();

  const dialog = screen.getByRole('dialog', /طلب تعبئة متعدد المنتجات/);
  await expect(dialog.getByLabel('كمية Mosaic Mirror')).toBeVisible();
  const modalRowsHaveReferenceCardSurface = await browser.evaluate(() => Array.from(document.querySelectorAll('[role="dialog"] form#restock-form article')).every((row) => {
    const style = getComputedStyle(row);
    return style.backgroundColor !== 'rgba(0, 0, 0, 0)' && Number.parseFloat(style.borderRadius) > 0;
  }));
  expect(modalRowsHaveReferenceCardSurface).toBe(true);
  await expect.poll(() => browser.evaluate(() => {
    const products = Array.from(document.querySelectorAll('[role="dialog"] article'));
    return products.length === 2 && products.every((product) => {
      const image = product.querySelector('img');
      return product.querySelector('[role="img"]') !== null || Boolean(image?.complete && image.naturalWidth > 0);
    });
  })).toBe(true);
  await expect(dialog.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' })).toContainText(trayCode);
  await expect(dialog.getByRole('article').filter({ hasText: 'Mosaic Mirror' })).toContainText(codeFor('Mosaic Mirror'));
  await dialog.getByLabel('كمية Mosaic Mirror').fill('3');
  await dialog.getByLabel('كمية Stock Transfer Test Tray').fill('0');
  await expect(dialog.getByRole('alert')).toContainText('أكبر من 0');
  // The invalid value is still there after closing and reopening, so its alert is too.
  await dialog.getByRole('button', 'إغلاق', { exact: true }).last().tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (2)').tap();
  await expect(dialog.getByRole('alert')).toContainText('أكبر من 0');
  await dialog.getByLabel('كمية Stock Transfer Test Tray').fill('-1');
  await expect(dialog.getByRole('alert')).toContainText('أكبر من 0');
  await dialog.getByLabel('كمية Stock Transfer Test Tray').fill('1');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('inventory-restock-modal-ar-light-desktop');
  await dialog.getByLabel('كمية Stock Transfer Test Tray').fill('0');
  await dialog.getByRole('button', 'إرسال إلى مدير المتاجر').tap();
  // The message stands under its own product, and the focus moves to the wrong quantity.
  await expect(dialog.getByRole('article').filter({ hasText: 'Stock Transfer Test Tray' }).getByRole('alert')).toContainText('أكبر من 0');
  await expect(dialog.getByLabel('كمية Stock Transfer Test Tray')).toBeFocused();
  await dialog.getByLabel('كمية Stock Transfer Test Tray').fill('');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await browser.setViewport({ width: 390, height: 844 });
  await app.screenshot('restock-request-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await dialog.getByRole('button', 'إرسال إلى مدير المتاجر').tap();

  const sentNotice = screen.getByRole('alert').filter({ hasText: 'تم إرسال طلب التعبئة' });
  await expect(sentNotice).toContainText('بندان');
  await expect(main.getByRole('tab', 'المخزون', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await app.screenshot('inventory-restock-sent-ar-light-desktop');
  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await expect(main.getByRole('tab', 'طلباتي', { exact: true })).toHaveAttribute('aria-selected', 'true');
  // The newest request stands first (#86).
  const request = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'Stock Transfer Test Tray' });
  await expect(request).toContainText('تعبئة');
  await expect(screen.getByRole('alert')).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => Array.from(document.querySelectorAll('section[aria-label="طلبات المنتجات"] img'))
    .some((image) => !image.complete || image.naturalWidth === 0))).toBe(false);
  await expect(main.getByRole('heading', 'طلباتي المرسلة')).toBeVisible();
  const myTypes = main.getByRole('group', 'نوع طلباتي');
  await expect(myTypes.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
  await expect(myTypes.getByRole('button', /^طلبات تعبئة/)).toBeVisible();
  await expect(request).toContainText('منتجان');
  await expect(request).toContainText('عند مدير المتاجر');
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('my-requests-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('my-requests-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await request.getByRole('button', /Mosaic Mirror/).tap();
  const requestDetails = screen.getByRole('dialog', /طلب التعبئة/);
  await expect(requestDetails).toContainText('Mosaic Mirror');
  await expect(requestDetails).toContainText('Stock Transfer Test Tray');
  await expect(requestDetails).toContainText('المطلوب: 3 قطع');
  await expect(requestDetails).toContainText('بلا كمية (تقدير المدير)');
  await expect(requestDetails).toContainText('بانتظار المعالجة');
  await expect(requestDetails.getByRole('button', 'مقارنة المواقع')).toHaveCount(0);
  await expect(requestDetails).toContainText(trayCode);
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('my-request-details-ar-light-desktop');
  await requestDetails.getByRole('button', 'إغلاق').tap();

  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (1)').tap();
  const estimateDialog = screen.getByRole('dialog', /طلب تعبئة متعدد المنتجات/);
  await estimateDialog.getByRole('button', 'إرسال إلى مدير المتاجر').tap();
  await expect(sentNotice).toBeVisible();
  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await expect(main.getByRole('tab', 'طلباتي', { exact: true })).toHaveAttribute('aria-selected', 'true');
  // By name every asked product has a row of its own, beside the number of the request it came in.
  const alphabetical = () => main.getByLabel('ترتيب الطلبات').selectOption({ label: 'اسم المنتج (أبجدي)' });
  await alphabetical();
  const mosaicRows = main.getByRole('row').filter({ hasText: 'تعبئة' }).filter({ has: screen.getByRole('button', 'Mosaic Mirror', { exact: true }) });
  await expect(mosaicRows.nth(1)).toBeVisible();
  await expect(mosaicRows.filter({ hasText: 'مع منتج واحد في الطلب نفسه' }).first()).toBeVisible();
  await mosaicRows.first().getByRole('button', 'Mosaic Mirror', { exact: true }).tap();
  await expect(requestDetails).toContainText('Mosaic Mirror');

  await requestDetails.getByRole('button', 'إغلاق').tap();
  await main.getByRole('tab', 'المنتجات', { exact: true }).tap();
  await main.getByRole('searchbox', 'بحث عن منتج أو رمز QR…').fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'طلب تعبئة').tap();
  await expect(main.getByRole('tab', 'المخزون', { exact: true })).toHaveAttribute('aria-selected', 'true');
  const quickDialog = screen.getByRole('dialog', 'طلب تعبئة متعدد المنتجات (1)');
  await expect(quickDialog.getByLabel('كمية Mosaic Mirror')).toBeVisible();
  await quickDialog.getByRole('button', 'حذف Mosaic Mirror').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await alphabetical();
  await mosaicRows.first().getByRole('button', 'Mosaic Mirror', { exact: true }).tap();
  await expect(requestDetails).toBeVisible();

  await browser.setViewport({ width: 390, height: 844 });
  const historyViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(historyViewport.scrollWidth).toBeLessThanOrEqual(historyViewport.width);
  await app.screenshot('restock-request-history-mobile');
});

// Before the next journey: it signs this session out.
test('#179 leaving with a filled restock window asks first, and the question answers to the keyboard', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', /^مراجعة وإرسال طلب التعبئة/).tap();
  const dialog = screen.getByRole('dialog', /طلب تعبئة متعدد المنتجات/);
  const quantity = dialog.getByLabel('كمية Mosaic Mirror');
  await quantity.fill('3');
  const url = await browser.url();
  await browser.evaluate(() => window.history.back());
  const question = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  const discard = question.getByRole('button', 'تجاهل التغييرات');
  await expect(question.getByRole('button', 'متابعة التعديل')).toBeFocused();
  await browser.keyboard.press('Tab');
  await expect(discard).toBeFocused();
  // Escape answers the question alone: the window under it stays, with its quantity.
  await browser.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(quantity).toHaveValue('3');
  await expect(browser).toHaveURL(url);
});

test('#179 quantities kept after the restock window closes stay through a filter, and leaving the page asks', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  const search = main.getByLabel('بحث في أرصدة المنتجات');
  await search.fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  const review = main.getByRole('button', /^مراجعة وإرسال طلب التعبئة/);
  await review.tap();
  const dialog = screen.getByRole('dialog', /طلب تعبئة متعدد المنتجات/);
  const quantity = dialog.getByLabel('كمية Mosaic Mirror');
  await quantity.fill('3');
  await dialog.getByRole('button', 'إغلاق').last().tap();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => asksBeforeUnload(browser), { message: 'the kept quantity asks before a reload' }).toBe(true);

  // Looking for another product keeps the page, so it does not ask.
  const question = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  await search.fill('Wooden');
  await expect(browser).toHaveURL(/[?&]q=Wooden/);
  await expect(question).toHaveCount(0);
  await review.tap();
  await expect(quantity).toHaveValue('3');
  await dialog.getByRole('button', 'إغلاق').last().tap();

  await main.getByRole('tab', 'المنتجات', { exact: true }).tap();
  await question.getByRole('button', 'متابعة التعديل').tap();
  await review.tap();
  await expect(quantity).toHaveValue('3');
  await dialog.getByRole('button', 'إغلاق').last().tap();

  // A details action that belongs to another tab asks too, and still runs after the answer.
  await search.fill('Mosaic Mirror');
  const openBatch = async () => {
    await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', /^Mosaic Mirror/).tap();
    await screen.getByRole('dialog', 'Mosaic Mirror').getByRole('button', 'إضافة كمية').tap();
  };
  await openBatch();
  await question.getByRole('button', 'متابعة التعديل').tap();
  // The product is still open, as it was before the question.
  await screen.getByRole('dialog', 'Mosaic Mirror').getByRole('button', 'إغلاق').tap();
  await expect(review).toBeVisible();
  await openBatch();
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(main.getByRole('tab', 'المنتجات', { exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(screen.getByRole('dialog', 'إضافة كمية لمنتج موجود')).toBeVisible();
});

test('a requester sees split receipts, completion, purchase reopening, and closure history', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const sourceManager = credentials.user('manager2');
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');
  await app.open('/store/');

  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await expect(main.getByRole('tab', 'المخزون', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByLabel('بحث في أرصدة المنتجات').fill('Stock Transfer Test Tray');
  await main.getByRole('row').filter({ hasText: 'Stock Transfer Test Tray' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (2)').tap();
  await screen.getByRole('dialog', /طلب تعبئة متعدد المنتجات/).getByRole('button', 'إرسال إلى مدير المتاجر').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'تم إرسال طلب التعبئة' })).toBeVisible();

  const requesterRequests = await browserApi(browser, '/api/store-manager/product-requests');
  expect(requesterRequests.status).toBe(200);
  const request = requesterRequests.payload.data.requests.find((item) => item.type === 'restock'
    && item.lines?.some((line) => line.product?.name === 'Mosaic Mirror' && line.quantity === null)
    && item.lines?.some((line) => line.product?.name === 'Stock Transfer Test Tray' && line.quantity === null));
  expect(request).toBeTruthy();
  const mosaicLine = request.lines.find((line) => line.product.name === 'Mosaic Mirror');
  // A one-unit line, used at the end to send more than it needs.
  const overSent = await browserApi(browser, '/api/store-manager/product-requests', 'POST', { type: 'restock', items: [{ product_id: mosaicLine.product.id, quantity: 1 }] });
  expect(overSent.status).toBe(201);
  const overRequest = overSent.payload.data.request;

  await switchStaff({ app, browser, screen }, admin);
  await app.open('/admin/');
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  const reviewCard = main.getByRole('row').filter({ hasText: request.number });
  await expect(reviewCard).toBeVisible();
  await reviewCard.getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = screen.getByRole('dialog', /طلب التعبئة/);
  const mosaicReview = reviewDialog.getByRole('group', 'بند التعبئة: Mosaic Mirror');
  await expect(reviewDialog.getByRole('group', 'بند التعبئة: Stock Transfer Test Tray')).toBeVisible();
  // The next product to decide about has its comparison open from the start (#404).
  const comparisonPanel = mosaicReview.getByRole('region', 'مقارنة المواقع');
  await expect(comparisonPanel.getByRole('table')).toBeVisible();
  const comparisonData = await browserApi(browser, `/api/admin/product-requests/restock/${mosaicLine.id}/comparison`);
  expect(comparisonData.status).toBe(200);
  const sources = comparisonData.payload.data.comparison.locations
    .filter((location) => !location.is_requester && location.available_quantity >= 2);
  expect(sources.length).toBeGreaterThanOrEqual(2);

  const warehouseSource = sources.find((location) => location.kind === 'warehouse');
  const branchSource = sources.find((location) => location.kind === 'physical');
  expect(warehouseSource).toBeTruthy();
  expect(branchSource).toBeTruthy();
  for (const source of [warehouseSource, branchSource]) {
    if (source === branchSource) await mosaicReview.getByRole('button', 'مقارنة المواقع').tap();
    const sourceRow = comparisonPanel.getByRole('row').filter({ hasText: source.name });
    await sourceRow.getByRole('button', /^تحويل من هنا/).tap();
    await mosaicReview.getByLabel(/الكمية/).fill('2');
    await mosaicReview.getByRole('button', 'تأكيد وإشعار المرسل').tap();
    await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: `قطعتان من ${source.name} إلى` })).toBeVisible();
    // The approved panel closes once the transfer is confirmed.
    await expect(comparisonPanel).toHaveCount(0);
  }
  // The approved estimate flow offers completion as soon as a transfer exists.
  await expect(mosaicReview).toContainText('تلبية جزئية (مفتوح)');
  await expect(mosaicReview.getByRole('button', 'تأكيد اكتمال التلبية')).toBeVisible();
  await expect(mosaicReview.getByRole('list', 'تحويلات البند').getByRole('button', /^TR-/)).toHaveCount(2);
  await app.screenshot('admin-restock-review-ar-light-desktop');

  const reviewedRequests = await browserApi(browser, '/api/admin/product-requests');
  expect(reviewedRequests.status).toBe(200);
  const reviewedRequest = reviewedRequests.payload.data.requests.find((item) => item.number === request.number);
  expect(reviewedRequest).toBeTruthy();
  const reviewedMosaic = reviewedRequest.lines.find((line) => line.product.name === 'Mosaic Mirror');
  const transfers = reviewedMosaic.allocations.map((allocation) => allocation.transfer);
  const warehouseTransfer = reviewedMosaic.allocations.find((allocation) => allocation.source.name === warehouseSource.name)?.transfer;
  const branchTransfer = reviewedMosaic.allocations.find((allocation) => allocation.source.name === branchSource.name)?.transfer;
  expect(warehouseTransfer).toBeTruthy();
  expect(branchTransfer).toBeTruthy();
  await reviewDialog.getByRole('button', 'إغلاق', { exact: true }).tap();

  await main.getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible({ timeout: 10_000 });
  const transferRow = (reference: string) => main.getByRole('row').filter({ hasText: reference });
  const send = async (reference: string) => {
    await transferRow(reference).getByRole('button', `إرسال ${reference}`).tap();
    const opened = screen.getByRole('dialog', 'Mosaic Mirror');
    await opened.getByRole('button', 'تأكيد إرسال قطعتين').tap();
    await expect(opened).toContainText('بالطريق');
    await opened.press('Escape');
  };
  await send(warehouseTransfer.reference);
  await expect(transferRow(warehouseTransfer.reference)).toContainText('بالطريق');

  await switchStaff({ app, browser, screen }, sourceManager);
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 10_000 });
  await openFromRail(screen, 'إدارة المنتجات');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();

  await send(branchTransfer.reference);
  await expect(transferRow(branchTransfer.reference)).toContainText('بالطريق');

  await switchStaff({ app, browser, screen }, manager);
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 10_000 });
  await openFromRail(screen, 'إدارة المنتجات');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  for (const transfer of transfers) {
    await transferRow(transfer.reference).getByRole('button', 'Mosaic Mirror').tap();
    const transferCard = screen.getByRole('dialog', 'Mosaic Mirror');
    await expect(transferCard.getByRole('button', 'تأكيد استلام الكمية')).toBeVisible();
    const receipt = transferCard.getByLabel(`الكمية المستلمة الآن ${transfer.reference}`);
    const confirm = transferCard.getByRole('button', 'تأكيد استلام الكمية');
    // Nobody has counted yet, so nothing stands there to confirm.
    await expect(receipt).toHaveValue('');
    await expect(confirm).toBeDisabled();
    await receipt.fill('3');
    await expect(confirm).toBeDisabled();
    await expect(transferCard.getByRole('alert')).toContainText('بين 1 و2');
    if (transfer.reference === warehouseTransfer.reference) {
      await receipt.fill('1');
      await confirm.tap();
      await expect(transferCard).toContainText('نقص قيد التحقق');
      await expect(receipt).toHaveValue('');
      await expect(receipt).toHaveAttribute('max', '1');
      await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'قيد التحقق: قطعة واحدة، وتبقى الكمية محجوزة.' })).toBeVisible();
      // The missing piece turns up later.
      await receipt.fill('1');
    } else {
      await receipt.fill('2');
    }
    await transferCard.getByRole('button', 'تأكيد استلام الكمية').tap();
    await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: `اكتمل استلام ${transfer.reference}` })).toBeVisible();
    await expect(transferCard).toContainText('اكتمل الاستلام');
    await transferCard.press('Escape');
  }

  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  const requestCard = () => main.getByRole('row').filter({ hasText: request.number });
  await expect(requestCard()).toContainText('Mosaic Mirror');
  await requestCard().getByRole('button', /Mosaic Mirror/).tap();
  const requestDetails = screen.getByRole('dialog', /طلب التعبئة/);
  const requesterMosaic = requestDetails.getByRole('group', 'بند التعبئة: Mosaic Mirror');
  await expect(requesterMosaic).toContainText('تلبية جزئية (مفتوح)');
  await expect(requesterMosaic).toContainText('المحوّل: 4 قطع');
  await expect(requesterMosaic).toContainText('المستلم فعلياً: 4 قطع');
  await expect(requesterMosaic).toContainText(warehouseTransfer.reference);
  await expect(requesterMosaic).toContainText(branchTransfer.reference);
  await app.screenshot('requester-split-transfers-ar-light-desktop');
  await requestDetails.getByRole('button', 'إغلاق').tap();

  await switchStaff({ app, browser, screen }, admin);
  await app.open('/admin/');
  await openFromRail(screen, 'إدارة المنتجات');
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  const finalReviewCard = main.getByRole('row').filter({ hasText: request.number });
  await finalReviewCard.getByRole('button', /مراجعة الطلب/).tap();
  const finalReviewDialog = screen.getByRole('dialog', /طلب التعبئة/);
  const finalMosaicReview = finalReviewDialog.getByRole('group', 'بند التعبئة: Mosaic Mirror');
  const finalTrayReview = finalReviewDialog.getByRole('group', 'بند التعبئة: Stock Transfer Test Tray');
  await finalMosaicReview.getByRole('button', 'تأكيد اكتمال التلبية').tap();
  await expect(finalMosaicReview).toContainText('تمت التلبية بتحويل');
  await finalTrayReview.getByRole('button', 'ضعه بانتظار الشراء').tap();
  await expect(finalTrayReview.getByRole('button', 'إعادة لبانتظار المعالجة')).toBeVisible();
  await finalTrayReview.getByRole('button', 'إعادة لبانتظار المعالجة').tap();
  await expect(finalTrayReview.getByRole('button', 'ضعه بانتظار الشراء')).toBeVisible();
  await finalTrayReview.getByRole('button', 'إغلاق دون تلبية').tap();
  await finalTrayReview.getByLabel(/^سبب الإغلاق/).fill('Not available for this cycle');
  await finalTrayReview.getByRole('button', 'تأكيد الإغلاق').tap();
  await expect(finalTrayReview).toContainText('مغلق دون تلبية');
  await finalReviewDialog.getByRole('button', 'إغلاق', { exact: true }).tap();

  // Sending more than the line still needs warns, then goes through and leaves nothing remaining.
  const overComparison = await browserApi(browser, `/api/admin/product-requests/restock/${overRequest.lines[0].id}/comparison`);
  const overSource = overComparison.payload.data.comparison.locations.find((location) => !location.is_requester && location.available_quantity >= 2);
  expect(overSource).toBeTruthy();
  await main.getByRole('row').filter({ hasText: overRequest.number }).getByRole('button', /مراجعة الطلب/).tap();
  const overLine = screen.getByRole('dialog', /طلب التعبئة/).getByRole('group', 'بند التعبئة: Mosaic Mirror');
  const overPanel = overLine.getByRole('region', 'مقارنة المواقع');
  await overPanel.getByRole('row').filter({ hasText: overSource.name }).getByRole('button', /^تحويل من هنا/).tap();
  await expect(overLine.getByRole('note')).toHaveCount(0);
  await overLine.getByLabel(/الكمية/).fill('2');
  await expect(overLine.getByRole('note')).toContainText('تتجاوز المتبقي المطلوب');
  await app.screenshot('admin-restock-over-remaining-ar-light-desktop');
  await overLine.getByRole('button', 'تأكيد وإشعار المرسل').tap();
  await expect(overPanel).toHaveCount(0);
  await expect(overLine).toContainText('المحوّل: قطعتان');
  await expect(overLine).not.toContainText('المتبقي:');

  await switchStaff({ app, browser, screen }, manager);
  await app.open('/store/');
  await openFromRail(screen, 'إدارة المنتجات');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  // One product was sent and the other closed, so nobody has to do anything about it.
  await expect(requestCard().getByRole('button', /مراجعة/)).toHaveCount(0);
  await expect(requestCard()).toContainText('Mosaic Mirror');
  await expect(requestCard()).toContainText('Stock Transfer Test Tray');
  await requestCard().getByRole('button', /Mosaic Mirror/).tap();
  const finalDetails = screen.getByRole('dialog', /طلب التعبئة/);
  await expect(finalDetails.getByRole('group', 'بند التعبئة: Mosaic Mirror')).toContainText('تمت التلبية بتحويل');
  await expect(finalDetails.getByRole('group', 'بند التعبئة: Stock Transfer Test Tray')).toContainText('مغلق دون تلبية');
  await expect(finalDetails).toContainText('سبب الإغلاق: Not available for this cycle');
  await app.screenshot('requester-closed-request-ar-light-desktop');

  // The approved dialog shows no history ledger; the decisions stay recorded for the requester.
  const finalRequests = await browserApi(browser, '/api/store-manager/product-requests');
  const finalRequest = finalRequests.payload.data.requests.find((item) => item.number === request.number);
  const actions = (name) => finalRequest.lines.find((line) => line.product.name === name).events.map((event) => event.action);
  expect(actions('Mosaic Mirror')).toContain('completed');
  expect(actions('Stock Transfer Test Tray')).toContain('awaiting_purchase');
  expect(actions('Stock Transfer Test Tray')).toContain('reopened');
  expect(actions('Stock Transfer Test Tray')).toContain('closed');
});

test('an Online Manager submits a restock request in English dark mode and cannot review it', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    window.location.reload();
  });

  await expect(screen.getByRole('navigation', 'Main navigation')).toBeVisible({ timeout: 10_000 });
  await openFromRail(screen, 'Products');
  await main.getByRole('tab', 'Inventory', { exact: true }).tap();
  await expect(main.getByRole('tab', 'Inventory', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await expect(main.getByRole('region', 'Product stock levels').getByRole('table')).toBeVisible();
  await expect(main.getByRole('heading', 'Online Store Stock')).toBeVisible();
  const ids = await browser.evaluate(() => Array.from(document.querySelectorAll('main tbody button small'))
    .map((node) => Number(node.textContent?.match(/^DA-(\d+)$/)?.[1])).filter(Number.isFinite));
  const catalog = await browserApi(browser, '/api/online-manager/products');
  // What runs out stands first, and the newest first among equals (#404).
  const siteProducts = catalog.payload.data.products.filter((item) => item.has_site_balance).sort((a, b) => (a.own_stock ?? 0) - (b.own_stock ?? 0) || b.id - a.id);
  expect(siteProducts.length).toBeLessThan(catalog.payload.data.products.length);
  expect(siteProducts.length).toBeGreaterThan(1);
  expect(ids).toEqual(siteProducts.map((item) => item.id));
  await main.getByLabel('Search stock items').fill('Mosaic Mirror');
  const mirror = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  // The Online Manager never sees warehouse or other stores' stock here (ADR 0006).
  await mirror.getByRole('button', /^Mosaic Mirror/).tap();
  const mirrorDetails = screen.getByRole('dialog', 'Mosaic Mirror');
  await expect(mirrorDetails).toContainText('Base Price');
  await expect.soft(mirrorDetails.getByText('DA-001', { exact: true })).toBeVisible();
  await expect(mirrorDetails).not.toContainText('QR-DA-');
  // Branches, the online store and the warehouse grant (offered); never the warehouse's own stock.
  await expect(mirrorDetails).toContainText('Downtown');
  await expect(mirrorDetails).toContainText('Warehouse allowance');
  await expect(mirrorDetails).not.toContainText('المستودع المركزي');
  await expect(mirrorDetails.getByRole('switch', 'Online visibility of Mosaic Mirror')).toBeVisible();
  await expect(mirrorDetails.getByRole('button', 'Refill Request')).toBeEnabled();
  // Selling sources can supply this product, but the online site's own balance is zero.
  await expect(mirrorDetails.getByRole('button', 'Transfer Stock')).toBeDisabled();
  await expect(mirrorDetails.getByText('No stock at this site')).toBeVisible();
  await mirrorDetails.getByRole('button', 'Close').tap();
  await mirror.getByRole('button', 'Add to Request').tap();
  await main.getByRole('button', 'Review & Send Restock (1)').tap();
  const dialog = screen.getByRole('dialog', /Multi-Item Restock Request/);
  await expect(dialog).toContainText('Leave quantity blank to let Stores Manager decide');
  const priorOwnRequests = await browserApi(browser, '/api/online-manager/product-requests/mine');
  expect(priorOwnRequests.status).toBe(200);
  const priorRequestIds = new Set(priorOwnRequests.payload.data.requests.map((item) => item.id));
  await dialog.getByRole('button', 'Send to Stores Manager').tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'sent to Stores Manager' })).toBeVisible();

  await main.getByRole('tab', 'My Requests', { exact: true }).tap();
  const ownRequests = await browserApi(browser, '/api/online-manager/product-requests/mine');
  expect(ownRequests.status).toBe(200);
  const createdRequest = ownRequests.payload.data.requests.find((item) => item.type === 'restock'
    && !priorRequestIds.has(item.id)
    && item.lines?.some((line) => line.product?.name === 'Mosaic Mirror'));
  expect(createdRequest).toBeTruthy();
  const requestNumber = createdRequest.number;
  const request = main.getByRole('row').filter({ hasText: requestNumber });
  await expect(request).toContainText('Restock');
  await request.getByRole('button', 'Mosaic Mirror').tap();
  const requesterDialog = screen.getByRole('dialog', /Restock Request/);
  await expect(requesterDialog).toContainText('Mosaic Mirror');
  await expect(requesterDialog).toContainText('No qty (Manager decides)');
  await app.screenshot('online-my-request-detail-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await browser.evaluate(() => {
    const bounds = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
    return Boolean(bounds && bounds.width <= window.innerWidth);
  })).toBe(true);
  await app.screenshot('online-my-request-detail-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await requesterDialog.getByRole('button', 'Close').tap();
  await main.getByRole('tab', 'Review Requests', { exact: true }).tap();
  await expect(main.getByRole('tab', 'Review Requests', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await expect(main.getByRole('row').filter({ hasText: requestNumber })).toHaveCount(0);
  const headerButtons = () => browser.evaluate(() => document.querySelector('[data-staff-page-head]:has(h1)')
    ?.querySelectorAll('button').length ?? -1);
  // The approved Review Requests header has no buttons; direct addition lives on the Products tab, in both languages.
  await expect(main.getByRole('group', 'Request type')).toBeVisible();
  expect(await headerButtons()).toBe(0);
  await main.getByRole('tab', 'Products', { exact: true }).tap();
  // The approved add window (#86) adds and approves straight into the Online store.
  await main.getByRole('button', 'Add Product', { exact: true }).tap();
  const directDialog = screen.getByRole('dialog', 'Add New Product');
  await expect(directDialog.getByLabel('Available quantity')).toBeVisible();
  await expect(directDialog.getByRole('button', 'Add & Approve Now')).toBeVisible();
  await expect(directDialog).toContainText('Direct addition to the Online store');
  await expect(directDialog).not.toContainText('الكمية');
  await directDialog.getByRole('button', 'Close').tap();
  await main.getByRole('tab', 'Review Requests', { exact: true }).tap();
  const reviewTypes = main.getByRole('group', 'Request type');
  await expect(reviewTypes.getByRole('button', /^All/)).toHaveAttribute('aria-pressed', 'true');
  await expect(reviewTypes.getByRole('button', /^Addition Requests/)).toBeVisible();
  await expect(reviewTypes.getByRole('button', /^Edit Requests/)).toBeVisible();
  await expect(reviewTypes.getByRole('button', /^Restock Requests/)).toHaveCount(0);
  const statusFilters = main.getByRole('group', 'Request status');
  await expect(statusFilters.getByRole('button', 'Open Requests')).toHaveAttribute('aria-pressed', 'true');
  await app.screenshot('online-review-queue-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('online-review-queue-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  const addition = main.getByRole('row').filter({ hasText: 'E2E Pending Online Brass Tray' });
  await expect(addition).toBeVisible();
  await addition.getByRole('button', /Review Request/).tap();
  const additionDialog = screen.getByRole('dialog', /Review Request/);
  await expect(additionDialog.getByLabel('Product Name', { exact: true })).toBeVisible();
  await expect(additionDialog.getByLabel('Price', { exact: true })).toBeVisible();
  await expect(additionDialog.getByLabel('Specifications', { exact: true })).toBeVisible();
  const additionImpact = additionDialog.getByRole('region', 'Stock Impact by Location');
  await expect(additionImpact.getByRole('row').filter({ hasText: 'Warehouse allowance' })).toBeVisible();
  await expect(additionDialog.getByRole('button', 'Approve', { exact: true })).toBeVisible();
  await expect(additionDialog.getByRole('button', 'Reject with Reason')).toBeVisible();
  await checkProposedCard({ browser, expect });
  await app.screenshot('online-review-addition-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await checkProposedCard({ browser, expect });
  await app.screenshot('online-review-addition-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await additionDialog.getByRole('button', 'Close').tap();
  const modification = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'Edit' }).first();
  await modification.getByRole('button', /Review Request/).tap();
  const modificationDialog = screen.getByRole('dialog', /Review Request/);
  await expect(modificationDialog.getByLabel('Product Name', { exact: true })).toBeVisible();
  await expect(modificationDialog.getByLabel('Price', { exact: true })).toBeVisible();
  await expect(modificationDialog.getByLabel('Specifications', { exact: true })).toBeVisible();
  await expect(modificationDialog.getByRole('region', 'Stock Impact by Location').getByRole('table')).toBeVisible();
  await expect(modificationDialog.getByRole('button', 'Approve', { exact: true })).toBeVisible();
  await expect(modificationDialog.getByRole('button', 'Reject with Reason')).toBeVisible();
  await modificationDialog.getByRole('button', 'Close').tap();
  await main.getByLabel('Sort requests').selectOption({ label: 'Product Name (A–Z)' });
  // Requests for one product stand together by name.
  const mosaicRows = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(mosaicRows.nth(1)).toBeVisible();
  await mosaicRows.first().getByRole('button', 'Mosaic Mirror', { exact: true }).tap();
  const groupedRequestDialog = screen.getByRole('dialog', /Review Request/);
  await expect(groupedRequestDialog).toContainText('Mosaic Mirror');
  await groupedRequestDialog.getByRole('button', 'Close').tap();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
});
