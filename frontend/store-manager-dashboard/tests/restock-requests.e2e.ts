import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

async function signInAs(app, browser, screen, user) {
  const logoutStatus = await browser.evaluate(async () => {
    await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
    const cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
    if (!cookie) throw new Error('Staff CSRF cookie is unavailable.');
    const response = await fetch('/api/staff/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent(cookie.slice('XSRF-STAFF='.length)) },
    });
    return response.status;
  });
  expect(logoutStatus).toBe(204);

  await app.open('/staff/login');
  const english = await browser.evaluate(() => localStorage.getItem('damascene.auth.staff.language.v1') === 'en');
  await screen.getByLabel(english ? 'Email address' : 'البريد الإلكتروني').fill(user.username);
  await screen.getByLabel(english ? 'Password' : 'كلمة المرور').fill(user.password);
  await screen.getByRole('button', english ? 'Sign in' : 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL(user.username === credentials.user('admin').username ? '/admin/' : '/store/');
}

async function browserApi(browser, path, method = 'GET', body) {
  return browser.evaluate(async ({ path, method, body }) => {
    const headers = { Accept: 'application/json' };
    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (unsafe) {
      let cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
      if (!cookie) {
        await fetch('/sanctum/staff/csrf-cookie', { credentials: 'include' });
        cookie = document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='));
      }
      if (!cookie) throw new Error('Staff CSRF cookie is unavailable.');
      headers['Content-Type'] = 'application/json';
      headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie.slice('XSRF-STAFF='.length));
    }
    const response = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      body: body == null ? undefined : JSON.stringify(body),
    });
    return { status: response.status, payload: await response.json().catch(() => null) };
  }, { path, method, body: body ?? null });
}

async function closeMobileDrawerIfOpen(browser, navigation, activeItem) {
  const isOpen = await browser.evaluate(() => {
    const drawer = document.querySelector('nav[aria-label="القائمة الرئيسية"], nav[aria-label="Main navigation"]');
    if (!drawer) return false;
    return getComputedStyle(drawer).transform === 'none';
  });
  if (isOpen) await navigation.getByRole('button', activeItem).tap();
  await expect.poll(() => browser.evaluate(() => {
    const drawer = document.querySelector('nav[aria-label="القائمة الرئيسية"], nav[aria-label="Main navigation"]');
    if (!drawer) return true;
    return getComputedStyle(drawer).transform !== 'none';
  })).toBe(true);
}

test('a branch manager submits a multi-item restock with an optional manager estimate', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
    window.location.reload();
  });

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await expect(main.getByRole('heading', 'إدارة المخزون', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', /أصناف الموقع/)).toHaveAttribute('aria-pressed', 'true');
  const lowStockMetric = main.getByRole('button', /مخزون منخفض/);
  const outOfStockMetric = main.getByRole('button', /نافد المخزون/);
  await expect(lowStockMetric).toBeVisible();
  await expect(outOfStockMetric).toBeVisible();
  await expect(main.getByRole('region', 'أرصدة الأصناف').getByRole('table')).toBeVisible();
  await app.screenshot('inventory-metrics-table-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(() => browser.evaluate(() => {
    const drawer = document.querySelector('aside');
    return !drawer || drawer.getBoundingClientRect().right <= 0 || drawer.getBoundingClientRect().left >= window.innerWidth;
  })).toBe(true);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('inventory-metrics-table-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await lowStockMetric.tap();
  await expect(lowStockMetric).toHaveAttribute('aria-pressed', 'true');
  await outOfStockMetric.tap();
  await expect(outOfStockMetric).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', /أصناف الموقع/).tap();
  await expect(main.getByRole('button', /أصناف الموقع/)).toHaveAttribute('aria-pressed', 'true');
  await main.getByLabel('البحث في المخزون').fill('Mosaic Mirror');
  const mirror = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await mirror.getByRole('button', 'إضافة للطلب').tap();
  await main.getByLabel('البحث في المخزون').fill('Copper Tray');
  const tray = main.getByRole('row').filter({ hasText: 'Copper Tray' });
  await tray.getByRole('button', 'إضافة للطلب').tap();
  const selection = main.getByRole('region', 'شريط طلب التعبئة');
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('[aria-label="شريط طلب التعبئة"]')).position)).toBe('static');
  const clearSelection = selection.getByRole('button', 'إلغاء تحديد الكل');
  await expect(clearSelection).toBeVisible();
  await clearSelection.focus();
  await clearSelection.press('Enter');
  await expect(selection).toHaveCount(0);
  await main.getByLabel('البحث في المخزون').fill('Mosaic Mirror');
  await expect(main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب')).toBeVisible();
  await mirror.getByRole('button', 'إضافة للطلب').tap();
  await main.getByLabel('البحث في المخزون').fill('Copper Tray');
  await tray.getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (2)').tap();

  const dialog = screen.getByRole('dialog', /طلب تعبئة متعدد الأصناف/);
  await expect(dialog.getByLabel('الكمية المطلوبة لـ Mosaic Mirror')).toBeVisible();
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
  await dialog.getByLabel('الكمية المطلوبة لـ Mosaic Mirror').fill('3');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('0');
  await expect(dialog.getByRole('alert')).toContainText('أكبر من صفر');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('-1');
  await expect(dialog.getByRole('alert')).toContainText('أكبر من صفر');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('1');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await app.screenshot('inventory-restock-modal-ar-light-desktop');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('0');
  await dialog.getByRole('button', 'إرسال طلب التعبئة').tap();
  await expect(dialog.getByRole('alert')).toContainText('أكبر من صفر');
  await dialog.getByLabel('الكمية المطلوبة لـ Copper Tray').fill('');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await browser.setViewport({ width: 390, height: 844 });
  await app.screenshot('restock-request-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await dialog.getByRole('button', 'إرسال طلب التعبئة').tap();

  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  const request = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).filter({ hasText: 'Copper Tray' });
  await expect(request).toContainText('طلب تعبئة');
  await screen.getByRole('button', 'إغلاق الإشعار').tap();
  await expect(screen.getByRole('alert')).toHaveCount(0);
  await expect.poll(() => browser.evaluate(() => Array.from(document.querySelectorAll('section[aria-label="طلبات المنتجات"] img'))
    .some((image) => !image.complete || image.naturalWidth === 0))).toBe(false);
  await expect(request.getByRole('button', /عرض التفاصيل/)).toBeVisible();
  await app.screenshot('my-requests-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await closeMobileDrawerIfOpen(browser, navigation, 'إدارة المنتجات');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('my-requests-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await request.getByRole('button', /عرض التفاصيل/).tap();
  const requestDetails = screen.getByRole('dialog', /تفاصيل الطلب/);
  await expect(requestDetails).toContainText('Mosaic Mirror');
  await expect(requestDetails).toContainText('Copper Tray');
  await expect(requestDetails).toContainText('3');
  await expect(requestDetails).toContainText('تقدير المدير');
  await expect(requestDetails).toContainText('الرصيد الحالي:');
  await app.screenshot('my-request-details-ar-light-desktop');
  await requestDetails.getByRole('button', 'إغلاق').tap();

  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await main.getByLabel('البحث في المخزون').fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (1)').tap();
  const estimateDialog = screen.getByRole('dialog', /طلب تعبئة متعدد الأصناف/);
  await estimateDialog.getByRole('button', 'إرسال طلب التعبئة').tap();
  await expect(main.getByRole('tab', 'طلباتي', { exact: true })).toHaveAttribute('aria-selected', 'true');
  const alphabetical = main.getByRole('group', 'الترتيب').getByRole('button', 'اسم المنتج (أبجدي)');
  await alphabetical.focus();
  await alphabetical.press('Enter');
  await expect(alphabetical).toHaveAttribute('aria-pressed', 'true');
  const mosaicGroup = main.getByRole('region', 'Mosaic Mirror');
  await expect(mosaicGroup.getByRole('button', 'فتح الطلب الأصلي').nth(1)).toBeVisible();
  await mosaicGroup.getByRole('button', 'فتح الطلب الأصلي').first().tap();
  await expect(screen.getByRole('dialog', /تفاصيل الطلب/)).toContainText('Mosaic Mirror');

  await browser.setViewport({ width: 390, height: 844 });
  const historyViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(historyViewport.scrollWidth).toBeLessThanOrEqual(historyViewport.width);
  await app.screenshot('restock-request-history-mobile');
});

test('a requester sees split receipts, completion, purchase reopening, and closure history', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const sourceManager = credentials.user('manager2');
  const admin = credentials.user('admin');
  const main = screen.getByRole('main');
  await app.open('/store/');

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'المخزون', { exact: true }).tap();
  await expect(main.getByRole('heading', 'إدارة المخزون', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البحث في المخزون').fill('Mosaic Mirror');
  await main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByLabel('البحث في المخزون').fill('Copper Tray');
  await main.getByRole('row').filter({ hasText: 'Copper Tray' }).getByRole('button', 'إضافة للطلب').tap();
  await main.getByRole('button', 'مراجعة وإرسال طلب التعبئة (2)').tap();
  await screen.getByRole('dialog', /طلب تعبئة متعدد الأصناف/).getByRole('button', 'إرسال طلب التعبئة').tap();

  const requesterRequests = await browserApi(browser, '/api/store-manager/product-requests');
  expect(requesterRequests.status).toBe(200);
  const request = requesterRequests.payload.data.requests.find((item) => item.type === 'restock'
    && item.lines?.some((line) => line.product?.name === 'Mosaic Mirror' && line.quantity === null)
    && item.lines?.some((line) => line.product?.name === 'Copper Tray' && line.quantity === null));
  expect(request).toBeTruthy();
  const mosaicLine = request.lines.find((line) => line.product.name === 'Mosaic Mirror');
  const copperLine = request.lines.find((line) => line.product.name === 'Copper Tray');

  await signInAs(app, browser, screen, admin);
  await app.open('/admin/');
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const reviewCard = main.getByRole('article').filter({ hasText: request.number });
  await expect(reviewCard).toBeVisible();
  await reviewCard.getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const mosaicReview = reviewDialog.getByRole('group', 'بند التعبئة: Mosaic Mirror');
  const copperReview = reviewDialog.getByRole('group', 'بند التعبئة: Copper Tray');
  await mosaicReview.getByRole('button', 'مقارنة الفروع').tap();
  const comparisonPanel = mosaicReview.getByRole('region', 'مقارنة الفروع');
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
    const sourceRow = comparisonPanel.getByRole('row').filter({ hasText: source.name });
    await sourceRow.getByRole('button', 'تحويل من هنا').tap();
    await mosaicReview.getByLabel('كمية التحويل').fill('2');
    await mosaicReview.getByRole('button', 'إنشاء تحويل مرتبط بالطلب').tap();
    await expect(mosaicReview.getByRole('status')).toContainText('تم إنشاء التحويل');
  }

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

  await main.getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const warehouseTransferCard = main.getByRole('article', { name: `التحويل ${warehouseTransfer.reference}` });
  await warehouseTransferCard.getByRole('button', /^تأكيد إرسال/).tap();
  await expect(warehouseTransferCard).toContainText('بالطريق');

  await signInAs(app, browser, screen, sourceManager);
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();

  const branchTransferCard = main.getByRole('article', { name: `التحويل ${branchTransfer.reference}` });
  await expect(branchTransferCard.getByRole('button', /^تأكيد إرسال/)).toBeVisible();
  await branchTransferCard.getByRole('button', /^تأكيد إرسال/).tap();
  await expect(branchTransferCard).toContainText('بالطريق');

  await signInAs(app, browser, screen, manager);
  await app.open('/store/');
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', 'التحويلات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  for (const transfer of transfers) {
    const transferCard = main.getByRole('article', { name: `التحويل ${transfer.reference}` });
    await expect(transferCard.getByRole('button', 'تأكيد الاستلام')).toBeVisible();
    await transferCard.getByLabel(`الكمية المستلمة الآن ${transfer.reference}`).fill('2');
    await transferCard.getByRole('button', 'تأكيد الاستلام').tap();
    await expect(transferCard).toContainText('اكتمل الاستلام');
  }

  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  const requestCard = () => main.getByRole('article').filter({ hasText: request.number });
  await expect(requestCard()).toContainText('Mosaic Mirror');
  await requestCard().getByRole('button', /عرض التفاصيل/).tap();
  const requestDetails = screen.getByRole('dialog', /تفاصيل الطلب/);
  await expect(requestDetails).toContainText('تلبية جزئية');
  await expect(requestDetails).toContainText('المستلم فعلياً: 4');
  const linkedTransfers = requestDetails.getByRole('region', 'التحويلات المرتبطة: Mosaic Mirror');
  await expect(linkedTransfers).toContainText('مستلم');
  await expect(linkedTransfers).toContainText(warehouseTransfer.reference);
  await expect(linkedTransfers).toContainText(branchTransfer.reference);
  await app.screenshot('requester-split-transfers-ar-light-desktop');
  await requestDetails.getByRole('button', 'إغلاق').tap();

  await signInAs(app, browser, screen, admin);
  await app.open('/admin/');
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  await expect(main.getByRole('heading', 'طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const finalReviewCard = main.getByRole('article').filter({ hasText: request.number });
  await finalReviewCard.getByRole('button', /مراجعة الطلب/).tap();
  const finalReviewDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const finalMosaicReview = finalReviewDialog.getByRole('group', 'بند التعبئة: Mosaic Mirror');
  const finalCopperReview = finalReviewDialog.getByRole('group', 'بند التعبئة: Copper Tray');
  await finalMosaicReview.getByRole('button', 'تأكيد الاكتمال').tap();
  await expect(finalMosaicReview).toContainText('تمت التلبية');
  await finalCopperReview.getByRole('button', 'بانتظار الشراء').tap();
  await expect(finalCopperReview.getByRole('button', 'إعادة فتح')).toBeVisible();
  await finalCopperReview.getByRole('button', 'إعادة فتح').tap();
  await expect(finalCopperReview.getByRole('button', 'بانتظار الشراء')).toBeVisible();
  await finalCopperReview.getByRole('button', 'إغلاق دون تلبية').tap();
  await finalCopperReview.getByLabel('سبب الإغلاق، اختياري').fill('Not available for this cycle');
  await finalCopperReview.getByRole('button', 'تأكيد الإغلاق').tap();
  await expect(finalCopperReview).toContainText('مغلق');

  await signInAs(app, browser, screen, manager);
  await app.open('/store/');
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('tab', 'طلباتي', { exact: true }).tap();
  await main.getByRole('group', 'الحالة').getByRole('button', 'كل الحالات').tap();
  await expect(requestCard()).toContainText('مغلق');
  await expect(requestCard()).toContainText('Mosaic Mirror');
  await expect(requestCard()).toContainText('Copper Tray');
  await requestCard().getByRole('button', /عرض التفاصيل/).tap();
  const finalDetails = screen.getByRole('dialog', /تفاصيل الطلب/);
  await expect(finalDetails).toContainText('تمت التلبية');
  await expect(finalDetails).toContainText('مغلق');
  await expect(finalDetails).toContainText('سبب الإغلاق: Not available for this cycle');
  await expect(finalDetails.getByRole('region', 'سجل المراجعة: Copper Tray')).toContainText('بانتظار الشراء');
  await expect(finalDetails.getByRole('region', 'سجل المراجعة: Copper Tray')).toContainText('إعادة فتح');
  await expect(finalDetails.getByRole('region', 'سجل المراجعة: Mosaic Mirror')).toContainText('تأكيد الاكتمال');
});

test('an Online Manager submits a restock request in English dark mode and cannot review it', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    window.location.reload();
  });
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية')).toBeVisible({ timeout: 10_000 });

  const navigation = screen.getByRole('navigation', 'Main navigation');
  await navigation.getByRole('button', 'Products').tap();
  await main.getByRole('tab', 'Inventory', { exact: true }).tap();
  await expect(main.getByRole('heading', 'Inventory', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('Search inventory').fill('Mosaic Mirror');
  const mirror = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await mirror.getByRole('button', 'Add to Request').tap();
  await main.getByRole('button', 'Review & Send Restock (1)').tap();
  const dialog = screen.getByRole('dialog', /Multi-item restock request/);
  await expect(dialog).toContainText('Leave quantity blank for the manager to estimate');
  const priorOwnRequests = await browserApi(browser, '/api/online-manager/product-requests/mine');
  expect(priorOwnRequests.status).toBe(200);
  const priorRequestIds = new Set(priorOwnRequests.payload.data.requests.map((item) => item.id));
  await dialog.getByRole('button', 'Submit restock request').tap();

  await main.getByRole('tab', 'My Requests', { exact: true }).tap();
  const ownRequests = await browserApi(browser, '/api/online-manager/product-requests/mine');
  expect(ownRequests.status).toBe(200);
  const createdRequest = ownRequests.payload.data.requests.find((item) => item.type === 'restock'
    && !priorRequestIds.has(item.id)
    && item.lines?.some((line) => line.product?.name === 'Mosaic Mirror'));
  expect(createdRequest).toBeTruthy();
  const requestNumber = createdRequest.number;
  const request = main.getByRole('article').filter({ hasText: requestNumber });
  await expect(request).toContainText('Restock');
  await request.getByRole('button', /View Details/).tap();
  const requesterDialog = screen.getByRole('dialog', /Request details/);
  await expect(requesterDialog).toContainText('Mosaic Mirror');
  await expect(requesterDialog).toContainText('Manager estimate');
  await app.screenshot('online-my-request-detail-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await closeMobileDrawerIfOpen(browser, navigation, 'Products');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await browser.evaluate(() => {
    const bounds = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
    return Boolean(bounds && bounds.width <= window.innerWidth);
  })).toBe(true);
  await app.screenshot('online-my-request-detail-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await requesterDialog.getByRole('button', 'إغلاق').tap();
  await main.getByRole('tab', 'Review Requests', { exact: true }).tap();
  await expect(main.getByRole('heading', 'Review Requests', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('article').filter({ hasText: requestNumber })).toHaveCount(0);
  const reviewTypes = main.getByRole('tablist', 'Product requests');
  await expect(reviewTypes.getByRole('tab', /^All/)).toHaveAttribute('aria-selected', 'true');
  await expect(reviewTypes.getByRole('tab', /^Additions/)).toBeVisible();
  await expect(reviewTypes.getByRole('tab', /^Card edits/)).toBeVisible();
  await expect(reviewTypes.getByRole('tab', 'Restock requests')).toHaveCount(0);
  const statusFilters = main.getByRole('group', 'Request status');
  await expect(statusFilters.getByRole('button', 'Open requests')).toHaveAttribute('aria-pressed', 'true');
  await app.screenshot('online-review-queue-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await closeMobileDrawerIfOpen(browser, navigation, 'Products');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('online-review-queue-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  const addition = main.getByRole('article').filter({ hasText: 'E2E Pending Online Brass Tray' });
  await expect(addition).toBeVisible();
  await addition.getByRole('button', /Review Request/).tap();
  const additionDialog = screen.getByRole('dialog', /Review Request/);
  await expect(additionDialog.getByLabel(/Name/)).toBeVisible();
  await expect(additionDialog.getByLabel(/Approved price/)).toBeVisible();
  await expect(additionDialog.getByLabel(/Specifications/)).toBeVisible();
  await expect(additionDialog.getByRole('region', /Decision impact/)).toContainText('Preview after approval');
  await expect(additionDialog.getByRole('button', 'Approve addition')).toBeVisible();
  await expect(additionDialog.getByRole('button', 'Reject request')).toBeVisible();
  await app.screenshot('online-review-addition-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('online-review-addition-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await additionDialog.getByRole('button', 'إغلاق').tap();
  const modification = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' }).first();
  await modification.getByRole('button', /Review Request/).tap();
  const modificationDialog = screen.getByRole('dialog', /Review Request/);
  await expect(modificationDialog.getByLabel(/Name/)).toBeVisible();
  await expect(modificationDialog.getByLabel(/Approved price/)).toBeVisible();
  await expect(modificationDialog.getByLabel(/Specifications/)).toBeVisible();
  await expect(modificationDialog.getByRole('region', /Decision impact/)).toContainText('does not change this location’s stock');
  await expect(modificationDialog.getByRole('button', 'Approve edit')).toBeVisible();
  await expect(modificationDialog.getByRole('button', 'Reject request')).toBeVisible();
  await modificationDialog.getByRole('button', 'إغلاق').tap();
  await main.getByRole('group', 'Sort requests').getByRole('button', 'Product Name (A–Z)').tap();
  const mosaicGroup = main.getByRole('region', 'Mosaic Mirror');
  await expect(mosaicGroup.getByRole('button', 'Open original request').nth(1)).toBeVisible();
  await mosaicGroup.getByRole('button', 'Open original request').first().tap();
  const groupedRequestDialog = screen.getByRole('dialog', /Review Request/);
  await expect(groupedRequestDialog.getByRole('article')).toContainText('Mosaic Mirror');
  await groupedRequestDialog.getByRole('button', 'إغلاق').tap();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
});
