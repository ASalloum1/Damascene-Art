import { checkProposedCard } from '../../tests/support/productReview.ts';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

const hasArabicDigits = (browser) => browser.evaluate(() => /[\u0660-\u0669\u06F0-\u06F9]/.test(document.body.innerText));
const headerButtons = (browser) => browser.evaluate(() => document.querySelector('[data-staff-page-head]:has(h1)')
  ?.querySelectorAll('button').length ?? -1);

test('an admin can review additions and modifications in English', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    window.location.reload();
  });
  const navigation = screen.getByRole('navigation', 'Main navigation');
  await navigation.getByRole('link', 'Products').tap();
  await main.getByRole('tab', 'Review Requests', { exact: true }).tap();
  await expect(main.getByRole('tab', 'Review Requests', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });

  const typeFilters = main.getByRole('group', 'Request type');
  await expect(typeFilters.getByRole('button', /^All/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', 'Open Requests')).toHaveAttribute('aria-pressed', 'true');
  await app.screenshot('product-request-queue-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(navigation).toBeHidden();
  const queueViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(queueViewport.scrollWidth).toBeLessThanOrEqual(queueViewport.width);
  await app.screenshot('product-request-queue-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });

  const additionCard = () => main.getByRole('row').filter({ hasText: 'E2E Pending Brass Tray' });
  await expect(additionCard().getByRole('button', /Review Request/)).toBeVisible();
  await expect(additionCard().getByLabel(/Name/)).toHaveCount(0);
  await additionCard().getByRole('button', /Review Request/).tap();
  const addition = () => screen.getByRole('dialog', /Review Request/);
  await expect(addition().getByLabel('Product Name', { exact: true })).toBeVisible();
  await expect(addition().getByLabel('Price', { exact: true })).toBeVisible();
  await expect(addition().getByLabel('Max quantity per order')).toHaveValue('');
  await expect(addition()).toContainText('Leave blank to use the global limit.');
  await expect(addition().getByLabel('Specifications', { exact: true })).toBeVisible();
  const additionImpact = addition().getByRole('region', 'Stock Impact by Location');
  await expect(additionImpact.getByRole('table')).toContainText('Before Decision');
  await expect(additionImpact.getByRole('table')).toContainText('After Decision');
  await expect(addition().getByRole('button', 'Approve', { exact: true })).toBeVisible();
  await expect(addition().getByRole('button', 'Reject with Reason')).toBeVisible();
  await checkProposedCard({ browser, expect });
  await app.screenshot('product-request-addition-detail-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const detailViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(detailViewport.scrollWidth).toBeLessThanOrEqual(detailViewport.width);
  const footerButtonHeights = await browser.evaluate(() => [...document.querySelectorAll('[role="dialog"] [class*="footerActions"] button')].map((button) => button.offsetHeight));
  expect(footerButtonHeights.length).toBeGreaterThan(0);
  expect(Math.max(...footerButtonHeights)).toBeLessThanOrEqual(46);
  await checkProposedCard({ browser, expect });
  await app.screenshot('product-request-addition-detail-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await screen.getByRole('dialog').getByRole('button', 'Close').tap();

  // PR-000002 is E2EProductRequestSeeder's edit; later seeders add more Mosaic Mirror edits.
  const modificationCard = () => main.getByRole('row').filter({ hasText: 'PR-000002' });
  await modificationCard().getByRole('button', /Review Request/).tap();
  const modification = () => screen.getByRole('dialog', /Review Request/);
  await expect(modification().getByLabel('Product Name', { exact: true })).toBeVisible();
  await expect(modification().getByLabel('Price', { exact: true })).toBeVisible();
  await expect(modification().getByLabel('Max quantity per order')).toHaveCount(0);
  await expect(modification().getByLabel('Specifications', { exact: true })).toBeVisible();
  // Editing the shared card moves no stock.
  const unchanged = modification().getByRole('region', 'Stock Impact by Location').getByRole('row').filter({ hasText: 'Total' }).getByRole('cell');
  await expect(unchanged.nth(0)).toHaveText(/^\d+$/);
  await expect(unchanged.nth(1)).toHaveText(await unchanged.nth(0).textContent());
  await expect(modification().getByRole('button', 'Approve', { exact: true })).toBeVisible();
  await modification().getByRole('button', 'Reject with Reason').tap();
  await expect(modification().getByLabel('Rejection Reason', { exact: true })).toBeVisible();
  await expect(modification().getByRole('button', 'Confirm Rejection')).toBeDisabled();
  await modification().getByRole('button', 'Cancel', { exact: true }).tap();
  await expect(modification().getByRole('button', 'Approve', { exact: true })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  await screen.getByRole('dialog').getByRole('button', 'Close').tap();
});

test('a failed request list shows one failure card with a retry and no empty queue', { session: 'admin' }, async ({ app, browser, screen }) => {
  const endpoint = '**/api/admin/product-requests*';
  await browser.route(endpoint, (route) => route.fulfill({ status: 503, json: {} }));
  await app.open('/products?tab=requests');
  const main = screen.getByRole('main');
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل طلبات المنتجات' });
  await expect(failure).toBeVisible({ timeout: 15_000 });
  await expect(main.getByText('لا توجد طلبات مطابقة للفلاتر الحالية.')).toHaveCount(0);
  await browser.unroute(endpoint);
  await failure.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('group', 'نوع الطلب')).toBeVisible();
  await expect(failure).toHaveCount(0);
});

test('#179 an empty price is named under its field and never approved as 0, and a typed review asks before closing', { session: 'admin' }, async ({ app, browser, screen }) => {
  let decisions = 0;
  await browser.route('**/api/admin/product-requests/*/review', (route) => {
    decisions += 1;
    return route.fulfill({ status: 503, json: {} });
  });
  await app.open('/products?tab=requests');
  const main = screen.getByRole('main');
  await main.getByRole('row').filter({ hasText: 'E2E Pending Brass Tray' }).getByRole('button', /مراجعة الطلب/).tap();
  const review = screen.getByRole('dialog', /مراجعة الطلب/);
  const price = review.getByLabel('السعر', { exact: true });
  await price.fill('');
  await review.getByRole('button', 'قبول', { exact: true }).tap();
  await expect(price).toBeFocused();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(review.getByText('أدخل السعر رقماً من 0 فما فوق، بمنزلتين عشريتين على الأكثر.')).toBeVisible();
  expect(decisions).toBe(0);

  const question = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  await browser.keyboard.press('Escape');
  await question.getByRole('button', 'متابعة التعديل').tap();
  await expect(price).toHaveValue('');
  await browser.keyboard.press('Escape');
  await question.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);
});

test('a review refused because the request changed reads it again once its window closes', { session: 'admin' }, async ({ app, browser, screen }) => {
  let reads = 0;
  const list = /\/api\/admin\/product-requests(\?|$)/;
  await browser.route(list, async (route) => { reads += 1; await route.continue(); });
  await browser.route('**/api/admin/product-requests/*/review', (route) => route.fulfill({ status: 409, json: {} }));
  await app.open('/products?tab=requests');
  const main = screen.getByRole('main');
  await main.getByRole('row').filter({ hasText: 'E2E Pending Brass Tray' }).getByRole('button', /مراجعة الطلب/).tap();
  const review = screen.getByRole('dialog', /مراجعة الطلب/);
  await review.getByLabel('السعر', { exact: true }).fill('75');
  await review.getByRole('button', 'قبول', { exact: true }).tap();
  await expect(review.getByRole('alert')).toContainText('أغلق الطلب وافتحه مجدداً');
  const whileOpen = reads;
  await browser.keyboard.press('Escape');
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'تجاهل التغييرات').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0);

  await expect.poll(() => reads).toBe(whileOpen + 1);
  await browser.unroute(list);
  await browser.unroute('**/api/admin/product-requests/*/review');
});

test('an admin reviews a branch request and directly adds a product into the warehouse', { session: 'admin' }, async ({ app, screen, browser }) => {
  const pendingProduct = 'E2E Pending Brass Tray';
  const product = `E2E Warehouse Card ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(main.getByRole('heading', /الرئيسية/, { level: 1 })).toBeVisible({ timeout: 10_000 });

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('link', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('review-queue-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(navigation).toBeHidden();
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('review-queue-ar-light-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  const typeFilters = main.getByRole('group', 'نوع الطلب');
  await expect(typeFilters.getByRole('button', /^الكل/)).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', 'الطلبات المفتوحة')).toHaveAttribute('aria-pressed', 'true');
  const restockCard = () => main.getByRole('row').filter({ hasText: 'RR-000001' });
  await expect(restockCard()).toBeVisible();
  await restockCard().getByRole('button', /مراجعة الطلب/).tap();
  const arabicRestockDialog = () => screen.getByRole('dialog', /طلب التعبئة/);
  // The next product to decide about has its comparison open from the start (#404).
  await expect(arabicRestockDialog().getByRole('region', 'مقارنة المواقع').getByRole('table')).toBeVisible();
  await arabicRestockDialog().getByRole('button', 'إغلاق').tap();
  // PR-000002 is E2EProductRequestSeeder's edit; later seeders add more Mosaic Mirror edits.
  const modificationCard = () => main.getByRole('row').filter({ hasText: 'PR-000002' });
  await modificationCard().getByRole('button', /مراجعة الطلب/).tap();
  const modificationRequest = () => screen.getByRole('dialog', /مراجعة الطلب/);
  await expect(modificationRequest()).toBeVisible();
  await expect(modificationRequest().getByLabel('اسم البطاقة', { exact: true })).toBeVisible();
  await expect(modificationRequest().getByLabel('الاسم بالإنجليزية (اختياري)')).toHaveCount(0);
  await expect(modificationRequest().getByLabel('السعر', { exact: true })).toBeVisible();
  await expect(modificationRequest().getByLabel('المواصفات', { exact: true })).toBeVisible();
  await expect(modificationRequest().getByRole('region', 'أثر القرار على كل رصيد')).toContainText('المستودع المركزي');
  await expect(modificationRequest().getByRole('button', 'قبول', { exact: true })).toBeVisible();
  await expect(modificationRequest().getByRole('button', 'رفض مع السبب')).toBeVisible();
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('review-request-modification-ar-light-desktop');
  await modificationRequest().getByRole('button', 'رفض مع السبب').tap();
  await modificationRequest().getByLabel('سبب الرفض', { exact: true }).selectOption({ label: 'سبب آخر' });
  const details = modificationRequest().getByLabel('توضيح سبب الرفض');
  await expect(details).toHaveAttribute('rows', '1');
  await details.fill('السعر غير واضح\nيرجى التحقق منه\nثم إعادة الطلب');
  expect(await browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    const note = dialog.querySelector('textarea[name="rejection_details"]');
    const reason = dialog.querySelector('select[name="rejection_reason"]');
    return getComputedStyle(note).resize === 'none' && note.clientHeight > reason.clientHeight && reason.offsetHeight >= 40;
  })).toBe(true);
  // The typed reason is not dropped without a question (#179).
  await screen.getByRole('dialog').getByRole('button', 'إغلاق').tap();
  await screen.getByRole('dialog', 'تغييرات غير محفوظة').getByRole('button', 'تجاهل التغييرات').tap();
  await typeFilters.getByRole('button', /^طلبات تعديل/).tap();
  await expect(modificationCard()).toBeVisible();
  await typeFilters.getByRole('button', /^طلبات إضافة/).tap();

  const pendingCard = () => main.getByRole('row').filter({ hasText: pendingProduct });
  await expect(pendingCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(pendingCard()).toContainText('3 قطع');
  await pendingCard().getByRole('button', /مراجعة الطلب/).tap();
  const pendingRequest = () => screen.getByRole('dialog', /مراجعة الطلب/);
  const impact = () => pendingRequest().getByRole('region', 'أثر القرار على كل رصيد');
  // The admin sees every location, including physical warehouse stock.
  await expect(impact()).toContainText('المستودع المركزي');
  const requestingStore = await browser.evaluate(() => Array.from(document.querySelectorAll('[role="dialog"] p'))
    .find((line) => line.textContent.startsWith('المتجر المقدّم'))?.querySelector('strong')?.textContent);
  const storeCells = () => impact().getByRole('row').filter({ hasText: requestingStore }).getByRole('cell');
  await expect(storeCells().nth(0)).toHaveText('0');
  await expect(storeCells().nth(1)).toHaveText('3');
  await pendingRequest().getByRole('button', /ربط بمنتج موجود/).tap();
  // #86: results show the DA code and the search accepts it, with or without the QR prefix.
  await pendingRequest().getByLabel('البحث في الكتالوج').fill('Mosaic Mirror');
  const mirrorCode = await browser.evaluate(() => document.querySelector('section[aria-label="اختيار المنتج الموجود"]')?.textContent.match(/DA-\d{3,}/)?.[0]);
  expect(mirrorCode).toBeTruthy();
  await pendingRequest().getByLabel('البحث في الكتالوج').fill(`qr-${mirrorCode}`);
  await pendingRequest().getByRole('button', /Mosaic Mirror/).tap();
  await expect(storeCells().nth(0)).toHaveText('3');
  await expect(storeCells().nth(1)).toHaveText('6');
  await browser.evaluate(() => document.querySelector('section[aria-label="أثر القرار على كل رصيد"]')?.scrollIntoView({ block: 'center' }));
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('pendingRequest-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(navigation).toBeHidden();
  await browser.evaluate(() => document.querySelector('section[aria-label="أثر القرار على كل رصيد"]')?.scrollIntoView({ block: 'center' }));
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
  const panelFits = await browser.evaluate(() => { const panel = document.querySelector('section[aria-label="أثر القرار على كل رصيد"]'); return panel.scrollWidth <= panel.clientWidth; });
  expect(panelFits).toBe(true);
  await app.screenshot('pendingRequest-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await pendingRequest().getByRole('button', 'تأكيد الربط وإضافة الكمية').tap();
  await main.getByRole('button', 'كل الحالات').tap();
  const linkedCard = () => main.getByRole('row').filter({ hasText: pendingProduct });
  await expect(linkedCard().getByText('تم الربط بمنتج موجود')).toBeVisible({ timeout: 10_000 });
  // Nobody has to decide about it any more, so its name opens it.
  await linkedCard().getByRole('button', pendingProduct).tap();
  const linkedRequest = screen.getByRole('dialog', /مراجعة الطلب/);
  await expect(linkedRequest).toContainText('حسمه Admin User');
  // The approved resolved panel names how it was settled (#130).
  await expect(linkedRequest).toContainText(/ربط بـ DA-\d{3}/);
  const savedCells = linkedRequest.getByRole('region', 'أثر القرار على كل رصيد').getByRole('row').filter({ hasText: requestingStore }).getByRole('cell');
  await expect(savedCells.nth(0)).toHaveText('3');
  await expect(savedCells.nth(1)).toHaveText('6');
  await linkedRequest.getByRole('button', 'إغلاق').tap();

  // The approved Review Requests header has no buttons; direct addition lives on the Products tab.
  expect(await headerButtons(browser)).toBe(0);
  await main.getByRole('tab', 'المنتجات', { exact: true }).tap();
  // The approved add window (#86) is the header's «إضافة منتج»: a new card, added and approved at once.
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const dialog = screen.getByRole('dialog', 'إضافة منتج جديد');
  // #161 keeps the toggle and sends its value without a sample on a new card.
  const qr = dialog.getByRole('region', 'رمز QR مشترك للمنتج (اختياري)');
  await qr.getByRole('switch', 'إنشاء رمز QR').tap();
  const images = await qr.getByRole('img').count();
  const placeholders = await dialog.getByText('QR-DA-XXX', { exact: true }).count();
  let enabled;
  await browser.route('**/api/admin/product-requests/direct-add', (route) => {
    enabled = /name="qr_enabled"\r?\n\r?\n([01])/.exec(route.request.postData ?? '')?.[1];
    return route.continue();
  });
  await dialog.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي' });
  await dialog.getByLabel('اسم المنتج').fill(product);
  await dialog.getByLabel('السعر المعتمد').fill('315');
  await dialog.getByLabel('المادة والمواصفات').fill('نحاس دمشقي، قطعة اختبار للمستودع');
  await dialog.getByLabel('الكمية المتاحة').fill('6');
  // The approved #98 draft gallery replaces the single upload card: the first photo becomes the primary.
  await dialog.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles('tests/fixtures/product-request.png');
  await expect(dialog.getByRole('article', 'صورة المنتج رقم 1')).toContainText('الصورة الأساسية');
  await dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(screen.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
  expect({ images, placeholders, enabled }).toEqual({ images: 0, placeholders: 0, enabled: '0' });
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  await main.getByRole('button', 'كل الحالات').tap();

  const directRequest = () => main.getByRole('row').filter({ hasText: product }).filter({ hasText: 'تم الاعتماد' });
  await expect(directRequest().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await expect(directRequest()).toContainText('المستودع المركزي');
  await directRequest().getByRole('button', product).tap();
  const directDetails = screen.getByRole('dialog', /مراجعة الطلب/);
  await expect(directDetails).toContainText('حسمه Admin User');
  await expect(directDetails).toContainText('إضافة مباشرة');
  await directDetails.getByRole('button', 'إغلاق').tap();

  await typeFilters.getByRole('button', /^طلبات تعبئة/).tap();
  await expect(restockCard()).toContainText('Mosaic Mirror');
  await restockCard().getByRole('button', /مراجعة الطلب/).tap();
  const restockDetails = screen.getByRole('dialog', /طلب التعبئة/);
  await expect(restockDetails).toContainText('تقدير المدير');
  const mosaicLine = restockDetails.getByRole('group', 'بند التعبئة: Mosaic Mirror');
  await expect(mosaicLine).toContainText('المطلوب: بلا كمية (تقدير المدير)');
  await expect(mosaicLine).toContainText('بانتظار المعالجة');
  await expect.poll(() => browser.evaluate(() => document.querySelector('[role="dialog"] [role="group"] img')?.naturalWidth ?? 0)).toBeGreaterThan(0);
  await expect(restockDetails.getByRole('button', 'تأكيد اكتمال التلبية')).toHaveCount(0);
  await expect(restockDetails.getByRole('button', 'ضعه بانتظار الشراء')).toBeVisible();
  const comparison = restockDetails.getByRole('region', 'مقارنة المواقع');
  await expect(comparison.getByRole('table')).toBeVisible();
  await expect(comparison.getByRole('button', 'آخر 30 يوماً')).toHaveAttribute('aria-pressed', 'true');
  await comparison.getByRole('button', 'آخر 7 أيام').tap();
  await expect(comparison.getByRole('button', 'آخر 7 أيام')).toHaveAttribute('aria-pressed', 'true');
  await restockDetails.getByRole('button', 'إغلاق دون تلبية').tap();
  await expect(restockDetails.getByLabel(/^سبب الإغلاق/)).toBeVisible();
  await restockDetails.getByRole('button', 'إلغاء').tap();
  await restockDetails.getByRole('button', 'مقارنة المواقع').tap();
  const transferSourceButton = comparison.getByRole('button', /^تحويل من هنا/).first();
  await transferSourceButton.tap();
  const transferFormLayout = await browser.evaluate(() => {
    const form = document.querySelector('[role="dialog"] form');
    const row = form?.querySelector('[class*="inlineFormRow"]');
    return row ? { formDisplay: getComputedStyle(form).display, rowDirection: getComputedStyle(row).flexDirection } : null;
  });
  expect(transferFormLayout).toEqual({ formDisplay: 'grid', rowDirection: 'row' });
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('restock-transfer-action-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(navigation).toBeHidden();
  const mobileTransferForm = await browser.evaluate(() => {
    const row = document.querySelector('[role="dialog"] form [class*="inlineFormRow"]');
    return row ? getComputedStyle(row).flexDirection : null;
  });
  expect(mobileTransferForm).toBe('column');
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('restock-transfer-action-ar-light-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await restockDetails.getByRole('button', 'إغلاق دون تلبية').tap();
  await expect(comparison).toHaveCount(0);
  // #179: the panels of a line replace each other, so a typed reason asks before its panel closes.
  const closeReason = restockDetails.getByLabel(/^سبب الإغلاق/);
  const unsaved = screen.getByRole('dialog', 'تغييرات غير محفوظة');
  await closeReason.fill('توقف إنتاجه');
  await restockDetails.getByRole('button', 'مقارنة المواقع').tap();
  await unsaved.getByRole('button', 'متابعة التعديل').tap();
  await expect(closeReason).toHaveValue('توقف إنتاجه');
  await restockDetails.getByRole('button', 'إلغاء').tap();
  await unsaved.getByRole('button', 'تجاهل التغييرات').tap();
  await expect(closeReason).toHaveCount(0);
  await restockDetails.getByRole('button', 'إغلاق').tap();

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
    window.location.reload();
  });
  await expect(screen.getByRole('tab', 'Review Requests', { exact: true })).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('tab', 'Review Requests', { exact: true }).tap();
  await expect(main.getByRole('tab', 'Review Requests', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await main.getByRole('button', /^Restock Requests/).tap();
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  await restockCard().getByRole('button', /Review Request/).tap();
  const englishRestockDialog = screen.getByRole('dialog', /Restock Request/);
  const englishComparison = englishRestockDialog.getByRole('region', 'Location comparison');
  await expect(englishComparison.getByRole('table')).toContainText('Available Now');
  await expect(englishComparison.getByRole('button', 'Last 30d')).toHaveAttribute('aria-pressed', 'true');
  const requesterRow = englishComparison.getByRole('row').filter({ hasText: 'Requester' });
  await expect(requesterRow.getByRole('button')).toHaveCount(0);
  expect(await hasArabicDigits(browser)).toBe(false);
  await app.screenshot('restock-comparison-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const comparisonLayout = await browser.evaluate(() => {
    const table = document.querySelector('[role="dialog"] section[aria-label="Location comparison"] table');
    if (!table) return null;
    return {
      table: getComputedStyle(table).display,
      header: getComputedStyle(table.querySelector('thead')).display,
      row: getComputedStyle(table.querySelector('tbody tr')).display,
    };
  });
  expect(comparisonLayout).toEqual({ table: 'block', header: 'none', row: 'grid' });
  const mobileWidths = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(mobileWidths.scrollWidth).toBeLessThanOrEqual(mobileWidths.width);
  expect(await browser.evaluate(() => {
    const panel = document.querySelector('[aria-label="Location comparison"]');
    return panel.scrollWidth <= panel.clientWidth;
  })).toBe(true);
  await app.screenshot('restock-comparison-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await englishComparison.getByRole('button', /^Transfer from here/).first().tap();
  const transferQuantity = englishRestockDialog.getByLabel(/^Qty/);
  const prefills = await browser.evaluate(() => {
    const input = document.querySelector('[role="dialog"] form input[type="number"]');
    return { value: Number(input.value), max: Number(input.max) };
  });
  expect(prefills.value).toBeGreaterThan(0);
  expect(prefills.value).toBeLessThanOrEqual(prefills.max);
  await englishRestockDialog.getByRole('button', 'Confirm & Notify Sender').tap();
  const created = screen.getByRole('region', 'Notifications').getByRole('alert').filter({ hasText: /Transfer TR-\d+ created/ });
  await created.waitFor({ timeout: 10_000 });
  const reference = (await created.textContent()).match(/TR-\d+/)?.[0] ?? '';
  expect(reference).not.toBe('');
  const englishLine = englishRestockDialog.getByRole('group', 'Restock line: Mosaic Mirror');
  await expect(englishLine).toContainText('Partially Fulfilled (Open)');
  await expect(englishLine.getByRole('list', 'Transfers of this line')).toContainText(reference);
  await expect(englishLine.getByRole('button', 'Mark Fulfilled')).toBeVisible();
  // The panel closes after a transfer; reopened, it stays exclusive with the close panel.
  await expect(englishComparison).toHaveCount(0);
  await englishRestockDialog.getByRole('button', 'Compare Locations').tap();
  await expect(englishComparison).toBeVisible();
  await englishRestockDialog.getByRole('button', 'Close Remainder').tap();
  await expect(englishComparison).toHaveCount(0);
  await expect(englishRestockDialog.getByLabel(/^Close reason/)).toBeVisible();
  await englishRestockDialog.getByRole('button', 'Cancel').tap();
  // Its number opens the transfer itself, which names the restock request it fulfils (#130).
  await englishLine.getByRole('button', reference).tap();
  const transfer = screen.getByRole('dialog', 'Mosaic Mirror');
  await expect(transfer).toContainText('Awaiting Sender', { timeout: 10_000 });
  await expect(transfer).toContainText(/RR-\d{6}/);
});
