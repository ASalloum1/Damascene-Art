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
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('نحاس مطروق، حواف محفورة يدويًا');
  await intake.getByLabel('السعر المقترح').fill('240');
  await intake.getByLabel('الكمية الواردة').fill('4');
  await intake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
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

test('a branch proposes a private gallery edit that a reviewer publishes for customers', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const main = screen.getByRole('main');

  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  const initialGallery = await browser.evaluate(async () => {
    const productsResponse = await fetch('/api/store-manager/products', { headers: { Accept: 'application/json' } });
    const products = (await productsResponse.json()).data.products;
    const product = products.find((item: { id: number; name: string }) => item.name === 'Mosaic Mirror');
    if (!product) throw new Error('The Mosaic Mirror E2E fixture is missing.');
    const galleryResponse = await fetch(`/api/store-manager/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { productId: product.id, images: (await galleryResponse.json()).data.images };
  });
  const initialGalleryPaths = initialGallery.images.map((image: { image_url: string }) => new URL(image.image_url, 'http://store.test').pathname);

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.open('/store/');
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await productRow.getByRole('button', 'طلب تعديل').tap();
  const editDialog = screen.getByRole('dialog', 'طلب تعديل بطاقة الصنف');
  const branchGallery = editDialog.getByRole('region', 'Proposed product gallery');
  await expect(branchGallery).toHaveAttribute('lang', 'en');
  await expect(branchGallery).toHaveAttribute('data-auth-theme', 'dark');
  await expect(branchGallery).toContainText(`${initialGallery.images.length} of 5 active images`);
  await expect(branchGallery.getByRole('listitem')).toHaveCount(initialGallery.images.length);
  await editDialog.getByLabel('المادة والمواصفات').fill('Branch proposed catalog details');
  await branchGallery.getByLabel('Choose gallery images').setInputFiles('tests/fixtures/product-request.png');
  await expect(branchGallery.getByRole('listitem')).toHaveCount(initialGallery.images.length + 1);
  const addedBranchImage = () => branchGallery.getByRole('listitem').filter({ hasText: 'Added' });

  await browser.setViewport({ width: 390, height: 844 });
  await branchGallery.getByRole('listitem').nth(0).getByRole('button', 'Request removal').tap();
  await expect(branchGallery).toContainText('Removal requested');
  await expect(branchGallery.getByRole('listitem').nth(1).getByText('Primary')).toBeVisible();
  await branchGallery.getByRole('listitem').nth(0).getByRole('button', 'Restore image').tap();
  await expect(branchGallery.getByRole('listitem').nth(1).getByText('Primary')).toBeVisible();
  await addedBranchImage().getByRole('button', 'Make primary').tap();
  await expect(addedBranchImage().getByText('Primary')).toBeVisible();
  for (let index = 0; index < initialGallery.images.length; index += 1) {
    await addedBranchImage().getByRole('button', /Move earlier/).tap();
  }
  await expect(branchGallery.getByText('Added')).toBeVisible();
  await branchGallery.getByLabel('Preview image 1').tap();
  await expect(screen.getByLabel('Close image preview')).toBeVisible();
  await app.screenshot('branch-proposed-gallery-mobile');
  await screen.getByLabel('Close image preview').tap();
  const [submittedResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    editDialog.getByRole('button', 'إرسال طلب التعديل').tap(),
  ]);
  expect(submittedResponse.status).toBe(201);
  const submitted = (await submittedResponse.json()).data.request;
  const submittedGallery = submitted.proposal.gallery.entries;
  expect(submittedGallery.filter((entry: { product_image_id?: number }) => entry.product_image_id).map((entry: { product_image_id: number }) => entry.product_image_id).sort((a: number, b: number) => a - b)).toEqual(initialGallery.images.map((image: { id: number }) => image.id).sort((a: number, b: number) => a - b));
  expect(submittedGallery[0].source).toBe('uploaded');
  expect(submittedGallery[0].is_primary).toBe(true);
  expect(submittedGallery[0].product_image_id).toBeUndefined();
  expect(submittedGallery[0].draft_image_id).toMatch(/^[0-9a-f-]{36}$/i);

  const requestCard = () => main.getByRole('article')
    .filter({ has: screen.getByRole('heading', 'Mosaic Mirror', { exact: true }), hasText: 'طلب تعديل بطاقة' });
  await expect(requestCard().getByText('بانتظار مراجعة مدير المتاجر أو مدير الأونلاين')).toBeVisible({ timeout: 10_000 });
  await expect(requestCard()).toContainText('طلب تعديل بطاقة');
  const customerGalleryBeforeApproval = await browser.evaluate(async () => {
    const response = await fetch('/api/customers/products', { headers: { Accept: 'application/json' } });
    return (await response.json()).data.products.find((item: { name: string }) => item.name === 'Mosaic Mirror');
  });
  expect(customerGalleryBeforeApproval.images.map((image: string) => new URL(image, 'http://customer.test').pathname).sort()).toEqual([...initialGalleryPaths].sort());

  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await browser.setViewport({ width: 1280, height: 800 });
  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await main.getByRole('button', /^طلبات تعديل البطاقة/).tap();

  const reviewCard = () => main.getByRole('article').filter({ has: screen.getByRole('heading', 'Mosaic Mirror', { exact: true }) });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  const reviewGallery = reviewCard().getByRole('region', 'مراجعة المعرض المقترح');
  await expect(reviewGallery).toHaveAttribute('lang', 'ar');
  await expect(reviewGallery).toHaveAttribute('data-auth-theme', 'light');
  await expect(reviewGallery.getByRole('listitem')).toHaveCount(initialGallery.images.length + 1);
  await expect(reviewGallery).toContainText(`${initialGallery.images.length + 1} من 5 صور نشطة`);
  await expect(reviewGallery).toContainText('حتى 5 ميغابايت للصورة');
  await expect(reviewGallery.getByLabel('معاينة الصورة 1')).toBeVisible();
  const reviewAddedImage = () => reviewGallery.getByRole('listitem').filter({ hasText: 'مضافة' });
  await reviewAddedImage().getByRole('button', 'طلب حذف الصورة').tap();
  await expect(reviewGallery).toContainText('مطلوب حذفها');
  await reviewAddedImage().getByRole('button', 'استعادة الصورة').tap();
  await reviewAddedImage().getByRole('button', 'تعيين كرئيسية').tap();

  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
  await app.screenshot('review-proposed-gallery-desktop');
  const galleryItems = reviewGallery.getByRole('listitem');
  await galleryItems.nth(1).dragTo(galleryItems.nth(0));
  await browser.setViewport({ width: 390, height: 844 });
  await reviewGallery.getByRole('listitem').nth(1).getByRole('button', /تقديم الصورة/).tap();
  const mobileViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(mobileViewport.scrollWidth).toBeLessThanOrEqual(mobileViewport.width);
  await app.screenshot('review-proposed-gallery-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  await reviewCard().getByRole('button', 'اعتماد التعديل').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });

  const published = await browser.evaluate(async (name: string) => {
    const response = await fetch('/api/customers/products', { headers: { Accept: 'application/json' } });
    const products = (await response.json()).data.products;
    return products.find((product: { name: string }) => product.name === name);
  }, 'Mosaic Mirror');
  expect(published.images).toHaveLength(initialGallery.images.length + 1);
  expect(published.image).toBe(published.images[0]);
  const publishedPaths = published.images.map((image: string) => new URL(image, 'http://customer.test').pathname);
  const newlyPublishedPaths = publishedPaths.filter((path: string) => !initialGalleryPaths.includes(path));
  expect(newlyPublishedPaths).toHaveLength(1);
  expect(new URL(published.image, 'http://customer.test').pathname).toBe(newlyPublishedPaths[0]);
  for (const path of initialGalleryPaths) expect(publishedPaths).toContain(path);
  expect(published.images.some((image: string) => image.includes('/api/scene/product-requests/'))).toBe(false);
});
