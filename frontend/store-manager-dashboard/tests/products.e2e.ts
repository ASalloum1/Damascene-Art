import { countIn } from '../../tests/support/countIn.mjs';
import { movePhoto } from '../../tests/support/savedPhoto.ts';
import { expectMobileDrawerClosed, openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// The approved catalog pages ten rows at a time (#86), so a journey searches for its product first.
const findProduct = (main, name, english = false) => main.getByLabel(english ? 'Search name or QR…' : 'بحث عن منتج أو رمز QR…').fill(name);

// Seeded by backend/database/seeders: branch and Online Manager accounts share
// one seeded catalog. This test creates a pending intake, then resolves it as
// the Online Manager through the real login and reviewer page.
test('a branch submits new stock and the Online Manager approves it once', async ({ app, screen, browser }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const product = `E2E Brass Tray ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/staff/login');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.reload();
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await openFromRail(screen, 'إدارة المنتجات');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await findProduct(main, 'Mosaic Mirror');
  const mosaicStock = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' }).getByRole('cell', /قطع/);
  await expect(mosaicStock).toBeVisible();
  const balanceBefore = String(countIn(await mosaicStock.textContent()));
  expect(balanceBefore).toMatch(/^[0-9]+$/);
  const balance = Number(balanceBefore);
  const balanceAfter = String(balance + 4);
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog');
  await expect(intake.getByRole('tab', 'الصور والمشهد')).toHaveAttribute('aria-selected', 'true');
  await intake.getByRole('tab', 'المعلومات').tap();
  const qrOption = intake.getByRole('region', 'رمز QR مشترك للمنتج (اختياري)');
  await expect(qrOption).toBeVisible();
  const qrToggle = qrOption.getByRole('button', 'مفعّل');
  await expect(qrToggle).toHaveAttribute('aria-pressed', 'true');
  await qrToggle.tap();
  await expect(qrOption.getByRole('button', 'تفعيل QR')).toHaveAttribute('aria-pressed', 'false');
  await qrOption.getByRole('button', 'تفعيل QR').tap();
  await expect(intake.getByText('QR-DA-XXX', { exact: true })).toHaveCount(0);
  await expect(qrOption.getByRole('img')).toHaveCount(0);
  await app.screenshot('qr-option-ar-light');
  await expect(intake.getByLabel('عدد الملصقات')).toHaveCount(0);
  await intake.getByLabel('اسم المنتج').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('نحاس مطروق، حواف محفورة يدويًا');
  await intake.getByLabel('السعر المقترح').fill('240');
  await expect(intake.getByLabel('أقصى كمية بالطلب')).toHaveCount(0);
  await expect(intake.getByLabel('الاسم بالإنجليزية (اختياري)')).toHaveCount(0);
  await intake.getByLabel('الكمية المتاحة').fill('4');
  // #131's proposed gallery replaces #130's temporary photo card in the branch add window.
  await intake.getByRole('tab', 'الصور والمشهد').tap();
  await intake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  const addGallery = intake.getByRole('region', 'صور المنتج');
  await expect(addGallery.getByRole('article', 'صورة المنتج رقم 1').getByText('الصورة الأساسية')).toBeVisible();
  await expect(addGallery.getByText('1 / 5', { exact: true })).toBeVisible();
  await expect(addGallery.getByText('مضافة')).toHaveCount(0);
  expect(await browser.evaluate(() => {
    const grid = document.querySelector('[role="dialog"] section[aria-label="صور المنتج"] article')?.parentElement;
    return grid?.lastElementChild?.getAttribute('role') === 'button';
  })).toBe(true);
  await app.screenshot('new-product-request-modal-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await browser.evaluate(() => {
    const bounds = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
    return Boolean(bounds && bounds.width <= window.innerWidth);
  })).toBe(true);
  await app.screenshot('new-product-request-modal-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  // Approved intake window (#86): one submit button, labelled for a branch request.
  await intake.getByRole('button', 'إرسال طلب الإضافة').tap();

  const branchRequest = () => main.getByRole('article').filter({ has: screen.getByRole('heading', product, { exact: true }) });
  await expect(branchRequest().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await expect(branchRequest()).toContainText('4 قطع');

  // The account page owns logout; signing in as the next role replaces the
  // current browser session without resetting the shared E2E database.
  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'إدارة المنتجات');
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  const reviewCard = () => main.getByRole('article').filter({ has: screen.getByRole('heading', product, { exact: true }) });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = () => screen.getByRole('dialog', /مراجعة الطلب/);
  // Online manager sees branches, the online store and the warehouse allowance, never warehouse stock.
  const impact = () => reviewDialog().getByRole('region', 'أثر القرار على كل رصيد');
  await expect(impact().getByRole('row').filter({ hasText: 'منحة المستودع' })).toBeVisible();
  await expect(impact()).not.toContainText('المستودع المركزي');
  const requestingStore = await browser.evaluate(() => Array.from(document.querySelectorAll('[role="dialog"] p'))
    .find((line) => line.textContent.startsWith('المتجر المقدّم'))?.querySelector('strong')?.textContent);
  const storeCells = () => impact().getByRole('row').filter({ hasText: requestingStore }).getByRole('cell');
  await expect(storeCells().nth(0)).toHaveText('0');
  await expect(storeCells().nth(1)).toHaveText('4');
  const totalCells = () => impact().getByRole('row').filter({ hasText: 'المجموع' }).getByRole('cell');
  await expect(totalCells().nth(0)).toHaveText('0');
  await expect(totalCells().nth(1)).toHaveText('4');
  await reviewDialog().getByRole('button', /ربط بمنتج موجود/).tap();
  await expect(reviewDialog().getByLabel('أقصى كمية بالطلب')).toHaveCount(0);
  await expect(reviewDialog().getByLabel('الاسم بالإنجليزية (اختياري)')).toHaveCount(0);
  await expect(reviewDialog().getByRole('button', 'تأكيد الربط وإضافة الكمية')).toBeDisabled();
  // The warehouse row is what the warehouse offers now: the bowl's one granted unit is sold, so 0.
  const allowanceCells = () => impact().getByRole('row').filter({ hasText: 'منحة المستودع' }).getByRole('cell');
  await reviewDialog().getByRole('button', /Fulfillment Test Bowl/).tap();
  await expect(allowanceCells().nth(0)).toHaveText('0');
  await reviewDialog().getByRole('button', /Mosaic Mirror/).tap();
  await expect(allowanceCells().nth(0)).toHaveText('2');
  await expect(storeCells().nth(0)).toHaveText(balanceBefore);
  await expect(storeCells().nth(1)).toHaveText(balanceAfter);
  await browser.evaluate(() => document.querySelector('[role="dialog"] section[aria-label="أثر القرار على كل رصيد"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('reviewCard-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await browser.evaluate(() => document.querySelector('[role="dialog"] section[aria-label="أثر القرار على كل رصيد"]')?.scrollIntoView({ block: 'center' }));
  const viewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width);
  const panelFits = await browser.evaluate(() => { const panel = document.querySelector('[role="dialog"] section[aria-label="أثر القرار على كل رصيد"]'); return panel.scrollWidth <= panel.clientWidth; });
  expect(panelFits).toBe(true);
  await app.screenshot('reviewCard-mobile');
  await browser.setViewport({ width: 1280, height: 720 });
  await browser.setViewport({ width: 1280, height: 720 });
  await reviewDialog().getByRole('button', /إضافة منتج جديد/).tap();
  await reviewDialog().getByLabel('السعر', { exact: true }).fill('260');
  await reviewDialog().getByLabel('الاسم بالإنجليزية (اختياري)').fill('Handmade Copper Tray');
  const limit = reviewDialog().getByLabel('أقصى كمية بالطلب');
  await expect(limit).toHaveValue('');
  await limit.fill('0');
  await reviewDialog().getByRole('button', 'قبول', { exact: true }).tap();
  await expect(limit).toHaveAttribute('aria-invalid', 'true');
  await expect(reviewDialog().getByRole('alert')).toContainText('أدخل عدداً صحيحاً من 1 حتى الحد العام');
  await limit.fill('2');
  await expect(limit).toHaveAttribute('aria-invalid', 'false');
  await reviewDialog().getByRole('button', 'قبول', { exact: true }).tap();
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  const savedProduct = await browser.evaluate(async (name: string) => {
    const reply = await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } });
    return (await reply.json()).data.products.find((row) => row.name === name);
  }, product);
  expect(savedProduct.max_quantity_per_order).toBe(2);
  expect(savedProduct.name_en).toBe('Handmade Copper Tray');
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  await expect(reviewDialog()).toContainText('حسمه');
  await expect(reviewDialog().getByLabel('أقصى كمية بالطلب')).toHaveCount(0);
  await expect(storeCells().nth(0)).toHaveText('0');
  await expect(storeCells().nth(1)).toHaveText('4');
});

test('a branch chooses an existing photo card and requests a stock addition', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/store/');
  // The browser remembers 250 requests, and the dev server sends every module by itself.
  await browser.evaluate(() => performance.setResourceTimingBufferSize(5000));
  await openFromRail(screen, 'إدارة المنتجات');
  const transferModuleRequested = () => browser.evaluate(() => performance
    .getEntriesByType('resource')
    .some((entry) => entry.name.includes('/src/pages/StockTransfersPage.jsx')));
  await expect.poll(transferModuleRequested).toBe(false);
  const transferTab = main.getByRole('tab', 'التحويلات', { exact: true });
  await transferTab.tap();
  await expect(main.getByRole('heading', 'تحويلات البضاعة', { level: 2 })).toBeVisible();
  await expect.poll(transferModuleRequested).toBe(true);
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('aria-selected') === 'true'
    && document.activeElement?.textContent?.includes('التحويلات'))).toBe(true);
  await main.getByRole('tab', 'المنتجات', { exact: true }).tap();
  // The approved catalog adds a batch from the product's row menu (#86), instead of a separate picker page.
  await findProduct(main, 'Mosaic Mirror');
  const mosaicRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await expect(mosaicRow).toBeVisible();
  await app.screenshot('existing-intake-picker-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('existing-intake-picker-mobile');
  await mosaicRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'إضافة دفعة').tap();
  const dialog = screen.getByRole('dialog', 'إضافة دفعة لمنتج موجود');
  await expect(dialog).toContainText('Mosaic Mirror');
  await expect(dialog).toContainText('QR-DA-001');
  await expect(dialog.getByRole('img', 'رمز QR للمنتج Mosaic Mirror')).toBeVisible();
  await expect(browser.locator('[role="dialog"] form section')).toHaveCount(0);
  await dialog.getByLabel('الكمية الواردة').fill('2');
  await app.screenshot('existing-intake-modal-ar-light-mobile');
  await browser.setViewport({ width: 1440, height: 900 });
  await app.screenshot('existing-intake-modal-ar-light-desktop');
  await dialog.getByRole('button', 'إرسال طلب الإضافة').tap();
  const request = main.getByRole('article').filter({ hasText: 'Mosaic Mirror' })
    .filter({ hasText: 'قطعتان' }).filter({ hasText: 'طلب إضافة' });
  await expect(request).toContainText('قطعتان');
  await expect(request).toContainText('بانتظار المراجعة');
  await expect(request.getByRole('button', /عرض التفاصيل/)).toBeVisible();
  await request.getByRole('button', /عرض التفاصيل/).tap();
  const requestDetails = screen.getByRole('dialog', /تفاصيل الطلب/);
  await expect(requestDetails).toContainText('Mosaic Mirror');
  await expect(requestDetails).toContainText('الكمية المطلوب إضافتها: قطعتان');
  await expect(requestDetails).toContainText('بانتظار المراجعة');
  await expect(requestDetails.getByRole('button', 'قبول', { exact: true })).toHaveCount(0);
  await requestDetails.getByRole('button', 'العودة إلى الطلبات').tap();
});

test('a manager selects approved product QR labels and downloads a print PDF', { session: 'store-manager' }, async ({ app, screen, browser }) => {
  const main = screen.getByRole('main');
  const dialogTransitionsAreSettled = () => browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    if (!dialog) return true;
    const backdrop = dialog.parentElement;
    const animations = [...dialog.getAnimations({ subtree: true }), ...backdrop.getAnimations({ subtree: true })];
    return Number.parseFloat(getComputedStyle(dialog).opacity) >= 0.99
      && Number.parseFloat(getComputedStyle(backdrop).opacity) >= 0.99
      && animations.every((animation) => animation.playState === 'finished' || animation.playState === 'idle');
  });
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.reload();
  const navigation = screen.getByRole('navigation', 'Main navigation');
  await expect(navigation.getByRole('link', 'Products')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'Products');
  await expect(main.getByRole('heading', 'Products', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(browser.locator('[data-auth-theme="dark"][lang="en"][dir="ltr"]')).toBeVisible();

  await findProduct(main, 'Mosaic Mirror', true);
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  // Approved column order: photo, product, category, price.
  const productPrice = (await productRow.getByRole('cell').nth(3).textContent()).trim();
  const labelPrice = `$${Number(productPrice.replace(/[^\d.]/g, '')).toLocaleString('en-US')}`;
  const stock = countIn(await productRow.getByRole('cell', /pieces?$/).textContent());
  await productRow.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Print QR Labels').tap();
  const singleDialog = screen.getByRole('dialog', 'Print Single-Product QR Labels');
  await expect(singleDialog.getByRole('img', 'QR code for Mosaic Mirror')).toBeVisible();
  await expect(singleDialog).toContainText('Mosaic Mirror');
  await expect(singleDialog).toContainText('QR-DA-001');
  await expect(singleDialog).toContainText(labelPrice);
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  await app.screenshot('single-label-modal-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const singleDialogFitsMobile = () => browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return dialog.scrollWidth <= dialog.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  });
  await expect.poll(singleDialogFitsMobile).toBe(true);
  await expectMobileDrawerClosed(screen);
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  await app.screenshot('single-label-modal-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  const singleQuantity = singleDialog.getByRole('group', 'Label quantity');
  await expect(singleQuantity).toHaveText(String(stock));
  await singleQuantity.getByRole('button', 'Increase label count').tap();
  await expect(singleQuantity).toHaveText(String(stock + 1));
  await singleQuantity.getByRole('button', 'Decrease label count').tap();
  const singleA4Download = await browser.waitForDownload(
    () => singleDialog.getByRole('button', 'Download PDF').tap(),
  );
  expect(singleA4Download.suggestedFilename).toBe('damascene-art-qr-labels-a4.pdf');
  await expect(singleDialog).toHaveCount(0);
  await productRow.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Print QR Labels').tap();
  await expect(singleDialog.getByRole('button', 'A4')).toHaveAttribute('aria-pressed', 'true');
  await singleDialog.getByRole('button', 'Thermal').tap();
  const singleThermalDownload = await browser.waitForDownload(
    () => singleDialog.getByRole('button', 'Download PDF').tap(),
  );
  expect(singleThermalDownload.suggestedFilename).toBe('damascene-art-qr-labels-thermal.pdf');
  await expect(singleDialog).toHaveCount(0);

  await findProduct(main, 'Mosaic Mirror', true);
  await expect(main.getByRole('row')).toHaveCount(2);
  const selectLabel = main.getByRole('button', 'Select QR label for Mosaic Mirror');
  await expect(selectLabel).toBeVisible();
  await selectLabel.tap();
  const selectedLabel = main.getByRole('button', 'Remove QR label for Mosaic Mirror');
  await expect(selectedLabel).toHaveAttribute('aria-pressed', 'true');
  const selection = main.getByRole('region', 'QR label selection');
  await expect(selection).toContainText('1 product selected for QR labels');
  const reviewAndPrint = selection.getByRole('button', 'Review & Print (1)');
  await expect.poll(() => browser.evaluate(() => getComputedStyle(
    document.querySelector('[aria-label="QR label selection"] button'),
  ).backgroundColor)).toBe('rgb(242, 209, 199)');
  await expect(screen.getByRole('alert').last()).toBeHidden();
  await browser.evaluate(() => document.querySelector('[aria-label="QR label selection"]')?.scrollIntoView({ block: 'center' }));
  await expect(selection).toBeVisible();
  await app.screenshot('qr-selection-bar-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expectMobileDrawerClosed(screen);
  await browser.evaluate(() => document.querySelector('[aria-label="QR label selection"]')?.scrollIntoView({ block: 'center' }));
  await expect(selection).toBeVisible();
  await app.screenshot('qr-selection-bar-en-dark-mobile');
  await browser.evaluate(() => document.querySelector('button[aria-label="Remove QR label for Mosaic Mirror"]')?.scrollIntoView({ block: 'center', inline: 'center' }));
  await expect.poll(() => browser.evaluate(() => {
    const action = document.querySelector('button[aria-label="Remove QR label for Mosaic Mirror"]');
    const table = action?.closest('table');
    const wrapper = table?.parentElement;
    const bounds = action?.getBoundingClientRect();
    return Boolean(action?.getAttribute('aria-pressed') === 'true'
      && wrapper && Math.abs(wrapper.scrollLeft) > 0
      && bounds && bounds.left >= 0 && bounds.right <= window.innerWidth);
  })).toBe(true);
  await expectMobileDrawerClosed(screen);
  await app.screenshot('qr-selection-row-action-en-dark-mobile-scrolled');
  await browser.setViewport({ width: 1280, height: 800 });
  await reviewAndPrint.tap();

  const dialog = screen.getByRole('dialog', 'Print Batch QR Labels (2 labels)');
  await expect(dialog).toBeVisible();
  const batchDialog = screen.getByRole('dialog');
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  const dialogTheme = await browser.evaluate(() => getComputedStyle(document.querySelector('[role="dialog"]')).backgroundColor);
  expect(dialogTheme).toBe('rgb(60, 36, 36)');
  await expect(batchDialog.getByRole('combobox', 'Label format')).toHaveCount(0);
  await expect(batchDialog).toContainText('Mosaic Mirror');
  await expect(batchDialog).toContainText('QR-DA-001');
  await expect(batchDialog).toContainText(labelPrice);
  await app.screenshot('batch-label-modal-en-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const batchDialogFitsMobile = () => browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return dialog.scrollWidth <= dialog.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  });
  await expect.poll(batchDialogFitsMobile).toBe(true);
  await expectMobileDrawerClosed(screen);
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  await app.screenshot('batch-label-modal-en-dark-mobile');
  await browser.setViewport({ width: 1280, height: 800 });
  const batchQuantity = batchDialog.getByRole('group', 'Labels for Mosaic Mirror');
  await expect(batchQuantity).toHaveText('2');
  await batchQuantity.getByRole('button', 'Increase label count').tap();
  await expect(batchQuantity).toHaveText('3');
  await batchDialog.getByRole('button', 'Thermal 50×30').tap();
  await expect(batchDialog.getByRole('button', 'Thermal 50×30')).toHaveAttribute('aria-pressed', 'true');
  const download = await browser.waitForDownload(
    () => batchDialog.getByRole('button', 'Download print PDF').tap(),
  );
  expect(download.suggestedFilename).toBe('damascene-art-qr-labels-thermal.pdf');
  await expect(screen.getByText('QR labels are ready.', { exact: true }).last()).toBeVisible();

  async function reopenBatch(copies: number) {
    await expect(batchDialog).toHaveCount(0);
    await reviewAndPrint.tap();
    await expect(batchQuantity).toHaveText(String(copies));
  }
  await reopenBatch(3);
  await batchDialog.getByRole('button', 'A4').tap();
  const a4Download = await browser.waitForDownload(
    () => batchDialog.getByRole('button', 'Download print PDF').tap(),
  );
  expect(a4Download.suggestedFilename).toBe('damascene-art-qr-labels-a4.pdf');

  await reopenBatch(3);
  for (let index = 0; index < 18; index += 1) await batchQuantity.getByRole('button', 'Increase label count').tap();
  await expect(batchQuantity.getByText('21', { exact: true })).toBeVisible();
  const oneA4PageDownload = await browser.waitForDownload(
    () => batchDialog.getByRole('button', 'Download print PDF').tap(),
  );
  expect(oneA4PageDownload.suggestedFilename).toBe('damascene-art-qr-labels-a4.pdf');
  await reopenBatch(21);
  await batchQuantity.getByRole('button', 'Increase label count').tap();
  await expect(batchQuantity.getByText('22', { exact: true })).toBeVisible();
  const twoA4PagesDownload = await browser.waitForDownload(
    () => batchDialog.getByRole('button', 'Download print PDF').tap(),
  );
  expect(twoA4PagesDownload.suggestedFilename).toBe('damascene-art-qr-labels-a4.pdf');

  await reopenBatch(22);
  await batchDialog.getByRole('button', 'Print').tap();
  await expect(browser.locator('iframe[title="QR label print preview"]')).toBeAttached();
  await batchDialog.getByRole('button', 'Close').tap();

  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await browser.reload();
  const arabicNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(arabicNavigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'إدارة المنتجات');
  await findProduct(main, 'Mosaic Mirror');
  const arabicRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  const arabicQrPrice = `$${Number(productPrice.replace(/[^\d.]/g, '')).toLocaleString('en-US')}`;
  // The row menu is keyboard operable: open, rove, and Escape back to its trigger.
  const focusedText = () => browser.evaluate(() => document.activeElement?.textContent?.trim() || document.activeElement?.getAttribute('aria-label'));
  // A key opens it on its first action; a press of the mouse chooses none until a key asks for one.
  await arabicRow.getByRole('button', 'خيارات').press('Enter');
  await expect.poll(() => browser.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('menuitem');
  const firstItem = await focusedText();
  await browser.keyboard.press('End');
  await expect.poll(focusedText).not.toBe(firstItem);
  await browser.keyboard.press('Home');
  await expect.poll(focusedText).toBe(firstItem);
  await browser.keyboard.press('Escape');
  await expect.poll(focusedText).toBe('خيارات');
  await arabicRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'طباعة ملصقات QR').tap();
  const arabicDialog = screen.getByRole('dialog', 'طباعة ملصقات QR لمنتج واحد');
  await expect(arabicDialog.getByRole('button', 'A4')).toHaveAttribute('aria-pressed', 'true');
  await expect(arabicDialog).toContainText('QR-DA-001');
  await expect(arabicDialog.getByText(arabicQrPrice, { exact: true })).toBeVisible();
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  const arabicFooterActionsAreLeftAligned = () => browser.evaluate(() => {
    const dialogElement = document.querySelector('[role="dialog"]');
    const footer = dialogElement?.querySelector('[class*="qrModalFooter"]:not([class*="qrBatchModalFooter"])');
    if (!footer) return false;
    const footerLeft = footer.getBoundingClientRect().left;
    const actionLeft = Math.min(...Array.from(footer.children).map((child) => child.getBoundingClientRect().left));
    return Math.abs(actionLeft - footerLeft) <= 1.5;
  });
  const arabicFormatIsAtToolbarLeft = () => browser.evaluate(() => {
    const toolbar = document.querySelector('[role="dialog"] [class*="qrSheetToolbar"]');
    const format = toolbar?.querySelector('[class*="qrFormatPills"]');
    return Boolean(toolbar && format && Math.abs(format.getBoundingClientRect().left - toolbar.getBoundingClientRect().left) <= 1.5);
  });
  await expect.poll(arabicFooterActionsAreLeftAligned).toBe(true);
  await expect.poll(arabicFormatIsAtToolbarLeft).toBe(true);
  await app.screenshot('single-label-modal-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const arabicDialogFitsMobile = () => browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return dialog.scrollWidth <= dialog.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  });
  await expect.poll(arabicDialogFitsMobile).toBe(true);
  await expectMobileDrawerClosed(screen);
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  await expect.poll(arabicFooterActionsAreLeftAligned).toBe(true);
  await app.screenshot('single-label-modal-ar-light-mobile');
  const arabicA4Download = await browser.waitForDownload(
    () => arabicDialog.getByRole('button', 'تنزيل PDF للمطبعة').tap(),
  );
  expect(arabicA4Download.suggestedFilename).toBe('damascene-art-qr-labels-a4.pdf');
  await expect(arabicDialog).toHaveCount(0);
  await arabicRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'طباعة ملصقات QR').tap();
  await arabicDialog.getByRole('button', 'حراري').tap();
  const arabicThermalDownload = await browser.waitForDownload(
    () => arabicDialog.getByRole('button', 'تنزيل PDF للمطبعة').tap(),
  );
  expect(arabicThermalDownload.suggestedFilename).toBe('damascene-art-qr-labels-thermal.pdf');

  await browser.setViewport({ width: 1280, height: 800 });
  await expect(arabicDialog).toHaveCount(0);

  async function captureSelectionBar(language, theme, suffix) {
    const english = language === 'en';
    await browser.setViewport({ width: 1280, height: 800 });
    await browser.evaluate(({ selectedLanguage, selectedTheme }) => {
      localStorage.setItem('damascene.auth.staff.language.v1', selectedLanguage);
      localStorage.setItem('damascene.auth.staff.theme.v1', selectedTheme);
    }, { selectedLanguage: language, selectedTheme: theme });
    await browser.reload();
    await expect(main.getByRole('heading', english ? 'Products' : 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
    await findProduct(main, 'Mosaic Mirror', english);
    const row = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
    await row.getByRole('button', english ? 'Select QR label for Mosaic Mirror' : 'تحديد ملصق QR للمنتج Mosaic Mirror').tap();
    const selectionBar = main.getByRole('region', english ? 'QR label selection' : 'تحديد ملصقات QR');
    await expect(selectionBar).toBeVisible();
    await expect.poll(() => browser.evaluate(() => getComputedStyle(
      document.querySelector('[class*="qrSelectionBar"] button'),
    ).backgroundColor)).toBe(theme === 'dark' ? 'rgb(242, 209, 199)' : 'rgb(70, 25, 31)');
    await browser.evaluate(() => document.querySelector('[class*="qrSelectionBar"]')?.scrollIntoView({ block: 'center' }));
    await app.screenshot(`qr-selection-${suffix}-desktop`);
    await browser.setViewport({ width: 390, height: 844 });
    await expectMobileDrawerClosed(screen);
    await browser.evaluate(() => document.querySelector('[class*="qrSelectionBar"]')?.scrollIntoView({ block: 'center' }));
    await expect(selectionBar).toBeVisible();
    await app.screenshot(`qr-selection-${suffix}-mobile`);
  }

  await captureSelectionBar('ar', 'light', 'ar-light');
  await captureSelectionBar('ar', 'dark', 'ar-dark');

  await browser.setViewport({ width: 1280, height: 800 });
  await findProduct(main, 'Mosaic Mirror');
  const arabicDarkRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await arabicDarkRow.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'طباعة ملصقات QR').tap();
  const arabicDarkDialog = screen.getByRole('dialog', 'طباعة ملصقات QR لمنتج واحد');
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  await expect.poll(arabicFooterActionsAreLeftAligned).toBe(true);
  await expect.poll(arabicFormatIsAtToolbarLeft).toBe(true);
  await app.screenshot('single-label-modal-ar-dark-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  await expect.poll(arabicDialogFitsMobile).toBe(true);
  await expectMobileDrawerClosed(screen);
  await expect.poll(dialogTransitionsAreSettled).toBe(true);
  await expect.poll(arabicFooterActionsAreLeftAligned).toBe(true);
  await app.screenshot('single-label-modal-ar-dark-mobile');
  await arabicDarkDialog.getByRole('button', 'إغلاق').tap();

  await captureSelectionBar('en', 'light', 'en-light');

  async function downloadLongIdentityPdf(format, language, fixture = 'full') {
    return browser.waitForDownload(() => browser.evaluate(async ({ labelFormat, labelLanguage, labelFixture }) => {
      const [browserModules, documentModule, qrModule] = await Promise.all([
        import(new URL('tests/browser-modules.js', document.baseURI)),
        import(new URL('src/utils/pdf/QrLabelsDocument.jsx', document.baseURI)),
        import(new URL('src/utils/qrCodeImage.js', document.baseURI)),
      ]);
      const { React, pdf } = browserModules;
      const qrCode = 'QR-DA-1234567890123456789';
      const qrImage = await qrModule.generateQrCodeImage(qrCode);
      const label = {
        id: 'long-qr-regression',
        qr_code: qrCode,
        name: labelFixture === 'overflow'
          ? 'Damascus Mosaic Mirror — زخارف نحاسية طويلة للاختبار مع تفاصيل إضافية Damascus Mosaic Mirror زخارف نحاسية طويلة للاختبار مع تفاصيل إضافية'
          : 'Damascus Mosaic Mirror — زخارف نحاسية طويلة للاختبار',
        category: { name: 'Handmade Decor / ديكور دمشقي يدوي طويل' },
        price: 999999999.99,
        qrImage: qrImage.dataUrl,
      };
      const pdfDocument = React.createElement(documentModule.default, {
        labels: [label],
        format: labelFormat,
        language: labelLanguage,
      });
      const blob = await pdf(pdfDocument).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `long-qr-${labelLanguage}-${labelFormat}${labelFixture === 'overflow' ? '-overflow' : ''}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, { labelFormat: format, labelLanguage: language, labelFixture: fixture }));
  }

  const longEnglishA4 = await downloadLongIdentityPdf('a4', 'en');
  expect(longEnglishA4.suggestedFilename).toBe('long-qr-en-a4.pdf');
  const longArabicThermal = await downloadLongIdentityPdf('thermal', 'ar');
  expect(longArabicThermal.suggestedFilename).toBe('long-qr-ar-thermal.pdf');
  const overflowingArabicThermal = await downloadLongIdentityPdf('thermal', 'ar', 'overflow');
  expect(overflowingArabicThermal.suggestedFilename).toBe('long-qr-ar-thermal-overflow.pdf');
});

test('a branch proposes a private gallery edit that a reviewer publishes for customers', async ({ app, browser, screen }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const main = screen.getByRole('main');
  const photo = 'tests/fixtures/product-request.png';

  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  const initialGallery = await browser.evaluate(async () => {
    const productsResponse = await fetch('/api/store-manager/products', { headers: { Accept: 'application/json' } });
    const products = (await productsResponse.json()).data.products;
    const product = products.find((item: { id: number; name: string }) => item.name === 'Mosaic Mirror');
    if (!product) throw new Error('The Mosaic Mirror E2E fixture is missing.');
    const galleryResponse = await fetch(`/api/store-manager/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { productId: product.id, images: (await galleryResponse.json()).data.images };
  });
  const saved = initialGallery.images.length;
  expect(saved).toBeGreaterThan(0);
  expect(saved).toBeLessThanOrEqual(2);
  const initialGalleryPaths = initialGallery.images.map((image: { image_url: string }) => new URL(image.image_url, 'http://store.test').pathname);

  // Branch edit request: English, dark, the approved #98 proposal grid.
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await app.open('/store/');
  await openFromRail(screen, 'Products');
  await findProduct(main, 'Mosaic Mirror', true);
  const productRow = main.getByRole('row').filter({ hasText: 'Mosaic Mirror' });
  await productRow.getByRole('button', 'Options').tap();
  await screen.getByRole('menuitem', 'Request Edit').tap();
  const editDialog = screen.getByRole('dialog', 'Request Edit: Mosaic Mirror');
  const branchGallery = editDialog.getByRole('region', 'Proposed Product Photos');
  const branchCard = (position: number) => branchGallery.getByRole('article', `Product photo ${position}`);
  await expect(branchGallery).toHaveAttribute('lang', 'en');
  await expect(branchGallery.getByRole('article')).toHaveCount(saved);
  await expect(branchGallery.getByText(`${saved} / 5`, { exact: true })).toBeVisible();
  await expect(branchCard(1).getByText('#1', { exact: true })).toHaveCount(0);
  await editDialog.getByRole('tab', 'Information').tap();
  await editDialog.getByLabel('Material & Specifications').fill('Branch proposed catalog details');
  await editDialog.getByRole('tab', 'Photos & scene').tap();
  await branchGallery.getByLabel('Choose gallery images').setInputFiles(photo);
  await expect(branchGallery.getByRole('article')).toHaveCount(saved + 1);
  await expect(branchCard(saved + 1).getByText('Added')).toBeVisible();
  await expect(branchGallery.getByText(`${saved + 1} / 5`, { exact: true })).toBeVisible();

  // Removing the saved primary marks it «To Remove» and promotes the first remaining active photo.
  await browser.setViewport({ width: 390, height: 844 });
  await branchCard(1).getByRole('button', 'Delete photo 1').tap();
  await branchCard(1).getByRole('group', 'Confirm deleting photo 1').getByRole('button', 'Request removal', { exact: true }).tap();
  await expect(branchCard(1).getByText('To Remove')).toBeVisible();
  await expect(branchCard(1).getByRole('button', 'Keep Photo')).toBeFocused();
  await expect(branchCard(1).getByText('Primary Photo')).toHaveCount(0);
  await expect(branchGallery.getByText(`${saved} / 5`, { exact: true })).toBeVisible();
  await expect(branchCard(2).getByText('Primary Photo')).toBeVisible();
  await branchCard(1).getByRole('button', 'Keep Photo').tap();
  await expect(branchCard(1).getByText('To Remove')).toHaveCount(0);
  await expect(branchCard(2).getByText('Primary Photo')).toBeVisible();

  // The added photo becomes primary, then moves to the front: the primary moves with it.
  // With one saved photo the promotion above already chose the added photo.
  if (saved > 1) await branchCard(saved + 1).getByRole('button', 'Set as Primary').tap();
  await expect(branchCard(saved + 1).getByText('Primary Photo')).toBeVisible();
  await movePhoto({ gallery: branchGallery, expect }, saved + 1, 1, true);
  await expect(branchCard(1).getByText('Added')).toBeVisible();
  await expect(branchCard(1).getByText('Primary Photo')).toBeVisible();
  await branchCard(1).getByRole('button', /^Zoom photo 1:/).tap();
  await expect(screen.getByLabel('Close preview')).toBeVisible();
  await app.screenshot('branch-proposed-gallery-en-dark-390');
  await screen.getByLabel('Close preview').tap();
  const branchViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(branchViewport.scrollWidth).toBeLessThanOrEqual(branchViewport.width);
  await browser.setViewport({ width: 1280, height: 800 });
  await app.screenshot('branch-proposed-gallery-en-dark-1280');
  const [submittedResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    editDialog.getByRole('button', 'Submit Edit Request').tap(),
  ]);
  expect(submittedResponse.status).toBe(201);
  const submitted = (await submittedResponse.json()).data.request;
  const submittedGallery = submitted.proposal.gallery.entries;
  expect(submittedGallery.filter((entry: { product_image_id?: number }) => entry.product_image_id).map((entry: { product_image_id: number }) => entry.product_image_id).sort((a: number, b: number) => a - b)).toEqual(initialGallery.images.map((image: { id: number }) => image.id).sort((a: number, b: number) => a - b));
  expect(submittedGallery[0].source).toBe('uploaded');
  expect(submittedGallery[0].is_primary).toBe(true);
  expect(submittedGallery[0].product_image_id).toBeUndefined();
  expect(submittedGallery[0].draft_image_id).toMatch(/^[0-9a-f-]{36}$/i);

  const customerGalleryBeforeApproval = await browser.evaluate(async () => {
    const response = await fetch('/api/customers/products', { headers: { Accept: 'application/json' } });
    return (await response.json()).data.products.find((item: { name: string }) => item.name === 'Mosaic Mirror');
  });
  expect(customerGalleryBeforeApproval.images.map((image: string) => new URL(image, 'http://customer.test').pathname).sort()).toEqual([...initialGalleryPaths].sort());

  // Reviewer: Arabic, light, the same proposal grid with change tags, editable before approval.
  await screen.getByRole('button', 'Account menu').tap();
  await screen.getByRole('button', 'Sign out').tap();
  // Wait for the sign-out navigation to finish, or the evaluate below can lose its page.
  await expect(screen.getByRole('heading', /^(Staff sign in|دخول المدراء)$/)).toBeVisible({ timeout: 10_000 });
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'إدارة المنتجات');
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  const reviewCard = () => main.getByRole('article').filter({ hasText: submitted.number });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const reviewGallery = reviewDialog.getByRole('region', 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)');
  const reviewCardAt = (position: number) => reviewGallery.getByRole('article', `صورة المنتج رقم ${position}`);
  await expect(reviewGallery).toHaveAttribute('lang', 'ar');
  await expect(reviewGallery.getByRole('article')).toHaveCount(saved + 1);
  await expect(reviewGallery.getByText(`${saved + 1} / 5`, { exact: true })).toBeVisible();
  await expect(reviewCardAt(1).getByText('مضافة')).toBeVisible();
  await expect(reviewCardAt(1).getByText('الصورة الأساسية')).toBeVisible();
  await expect(reviewCardAt(2).getByText('مضافة')).toHaveCount(0);

  // The reviewer requests a saved photo's removal and keeps it again, then adds a photo and makes it primary.
  await reviewCardAt(2).getByRole('button', 'حذف الصورة 2').tap();
  const confirmRemoval = reviewCardAt(2).getByRole('group', 'تأكيد حذف الصورة 2');
  await expect(confirmRemoval.getByRole('button', 'إلغاء')).toBeFocused();
  await expect(confirmRemoval).toContainText('طلب حذف الصورة 2 عند اعتماد التعديل؟');
  await confirmRemoval.getByRole('button', 'حذف', { exact: true }).tap();
  await expect(reviewCardAt(2).getByText('مطلوب حذفها')).toBeVisible();
  await expect(reviewCardAt(2).getByRole('button', 'إبقاء الصورة')).toBeFocused();
  await reviewCardAt(2).getByRole('button', 'إبقاء الصورة').tap();
  await expect(reviewCardAt(2).getByText('مطلوب حذفها')).toHaveCount(0);
  await reviewGallery.getByLabel('اختيار صور المعرض').setInputFiles(photo);
  await expect(reviewGallery.getByRole('article')).toHaveCount(saved + 2);
  await expect(reviewCardAt(saved + 2).getByText('مضافة')).toBeVisible();
  await reviewCardAt(saved + 2).getByRole('button', 'تعيين كرئيسية').tap();
  await expect(reviewCardAt(saved + 2).getByText('الصورة الأساسية')).toBeVisible();
  await expect(reviewCardAt(saved + 2).getByRole('button', `نقل الصورة ${saved + 2} من ${saved + 2}`)).toBeVisible();
  await expect(reviewCardAt(saved + 2)).not.toContainText(`#${saved + 2}`);
  await app.screenshot('review-proposed-gallery-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  const reviewViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(reviewViewport.scrollWidth).toBeLessThanOrEqual(reviewViewport.width);
  await app.screenshot('review-proposed-gallery-ar-light-390');
  await browser.setViewport({ width: 1280, height: 800 });

  const [reviewResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${submitted.id}/review`),
    reviewDialog.getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(reviewResponse.status).toBe(200);
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });

  const published = await browser.evaluate(async (name: string) => {
    const response = await fetch('/api/customers/products', { headers: { Accept: 'application/json' } });
    const products = (await response.json()).data.products;
    return products.find((product: { name: string }) => product.name === name);
  }, 'Mosaic Mirror');
  expect(published.images).toHaveLength(saved + 2);
  expect(published.image).toBe(published.images[0]);
  const publishedPaths = published.images.map((image: string) => new URL(image, 'http://customer.test').pathname);
  const newlyPublishedPaths = publishedPaths.filter((path: string) => !initialGalleryPaths.includes(path));
  expect(newlyPublishedPaths).toHaveLength(2);
  for (const path of initialGalleryPaths) expect(publishedPaths).toContain(path);
  expect(published.images.some((image: string) => image.includes('/api/scene/product-requests/'))).toBe(false);
  const staffGallery = await browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/online-manager/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images;
  }, initialGallery.productId);
  // Staff order is the arranged order; the reviewer's primary stays last.
  expect(staffGallery).toHaveLength(saved + 2);
  expect(staffGallery.findIndex((image: { is_primary: boolean }) => image.is_primary)).toBe(saved + 1);

  // Approval clears the temporary tags; reopening shows the clean approved gallery.
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  const approvedGallery = screen.getByRole('dialog', /مراجعة الطلب/).getByRole('region', 'الصور المقترحة / المعتمدة');
  await expect(approvedGallery.getByRole('article')).toHaveCount(saved + 2);
  await expect(approvedGallery.getByText('مضافة')).toHaveCount(0);
  await expect(approvedGallery.getByText('مطلوب حذفها')).toHaveCount(0);
  await expect(approvedGallery.getByRole('button', 'تعيين كرئيسية')).toHaveCount(0);
});
