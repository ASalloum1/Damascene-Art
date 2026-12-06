import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function waitForDeferred(signal: ReturnType<typeof deferred>, label: string) {
  const timeout = AbortSignal.timeout(15_000);
  return Promise.race([
    signal.promise,
    new Promise<never>((_, reject) => timeout.addEventListener(
      'abort',
      () => reject(new Error(`Timed out waiting for ${label}`)),
      { once: true },
    )),
  ]);
}

test('a branch attaches a marketing scene for central approval', async ({ app, screen, browser }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const product = `E2E Scene Vase ${Date.now()}`;
  const main = screen.getByRole('main');

  await app.open('/staff/login');
  await main.getByLabel('البريد الإلكتروني').fill(manager.username);
  await main.getByLabel('كلمة المرور').fill(manager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const navigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(navigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('مزهرية خزفية بزخرفة شامية');
  await intake.getByLabel('السعر المقترح').fill('180');
  await intake.getByLabel('الكمية الواردة').fill('2');
  await intake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  const [createdResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    intake.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(createdResponse.status).toBe(201);
  const created = await createdResponse.json();
  const requestId = created.data.request.id;
  const requestNumber = created.data.request.number;
  const pendingCustomerProduct = await browser.evaluate(async (name: string) => {
    const response = await fetch('/api/customers/products', { headers: { Accept: 'application/json' } });
    const payload = await response.json();
    return payload.data.products.find((item: { name: string }) => item.name === name) ?? null;
  }, product);
  expect(pendingCustomerProduct).toBeNull();

  const otherProduct = `E2E Scene Bowl ${Date.now()}`;
  await main.getByRole('tab', 'المنتجات', { exact: true }).tap();
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const secondIntake = screen.getByRole('dialog');
  await secondIntake.getByLabel('اسم الصنف').fill(otherProduct);
  await secondIntake.getByLabel('المادة والمواصفات').fill('وعاء خزفي بزخرفة شامية');
  await secondIntake.getByLabel('السعر المقترح').fill('140');
  await secondIntake.getByLabel('الكمية الواردة').fill('2');
  await secondIntake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  const [secondCreatedResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    secondIntake.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(secondCreatedResponse.status).toBe(201);
  const secondRequest = await secondCreatedResponse.json();

  const requestCard = () => main.getByRole('article').filter({ hasText: product });
  const imageIsLoaded = (alt: string) => browser.evaluate((label: string) => {
    const image = Array.from(document.images).find((item) => item.alt === label);
    return Boolean(image?.complete && image.naturalWidth > 0);
  }, alt);
  const expectImageLoaded = async (alt: string) => {
    try {
      await expect.poll(() => imageIsLoaded(alt)).toBe(true);
    } catch (error) {
      const imageState = await browser.evaluate(async (label: string) => {
        const image = Array.from(document.images).find((item) => item.alt === label);
        if (!image) return { found: false };
        const state: Record<string, unknown> = {
          found: true,
          complete: image.complete,
          naturalWidth: image.naturalWidth,
          path: new URL(image.currentSrc).pathname,
        };
        try {
          const response = await fetch(image.currentSrc, { cache: 'no-store' });
          state.status = response.status;
          state.contentType = response.headers.get('content-type');
          state.bytes = (await response.blob()).size;
        } catch (fetchError) {
          state.fetchError = fetchError instanceof Error ? fetchError.message : String(fetchError);
        }
        return state;
      }, alt);
      throw new Error(`Image failed to load: ${JSON.stringify(imageState)}; ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  await expect(requestCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });

  await navigation.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'إرفاق مشهد تسويقي بطلب المنتج', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('طلب المنتج').selectOption({ value: String(requestId) });
  const sourceImageAlt = 'صورة المنتج المرفقة بالطلب';
  await expect(screen.getByRole('img', sourceImageAlt)).toBeVisible();
  await expectImageLoaded(sourceImageAlt);

  const staleErrorStarted = deferred();
  const releaseStaleError = deferred();
  const staleErrorHandled = deferred();
  const staleSuccessReady = deferred();
  const releaseStaleSuccess = deferred();
  const staleSuccessHandled = deferred();
  let sceneRequestCount = 0;
  await browser.route('**/api/store-manager/product-requests/*/scene', async (route) => {
    if (sceneRequestCount++ === 0) {
      staleErrorStarted.resolve();
      await releaseStaleError.promise;
      await route.fulfill({ status: 422, json: { message: 'Invalid theme.' } });
      staleErrorHandled.resolve();
      return;
    }
    const response = await route.fetch();
    if (sceneRequestCount === 2) {
      staleSuccessReady.resolve();
      await releaseStaleSuccess.promise;
    }
    await route.fulfill({ status: response.status, json: await response.json() });
    if (sceneRequestCount === 2) staleSuccessHandled.resolve();
  });

  await screen.getByRole('button', 'اختيار النمط: دمشق القديمة').tap();
  await screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap();
  await waitForDeferred(staleErrorStarted, 'branch scene request');
  await screen.getByLabel('طلب المنتج').selectOption({ value: String(secondRequest.data.request.id) });
  releaseStaleError.resolve();
  await waitForDeferred(staleErrorHandled, 'branch stale-error response release');
  const requestTheme = screen.getByRole('button', 'اختيار النمط: دمشق القديمة');
  await requestTheme.tap();
  await expect(requestTheme).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('alert')).toHaveCount(0);

  await screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap();
  await waitForDeferred(staleSuccessReady, 'branch persisted scene response');
  await screen.getByLabel('طلب المنتج').selectOption({ value: String(requestId) });
  releaseStaleSuccess.resolve();
  await waitForDeferred(staleSuccessHandled, 'branch stale-success response release');
  await requestTheme.tap();
  await expect(requestTheme).toHaveAttribute('aria-pressed', 'true');
  await expect(screen.getByRole('img', 'معاينة المشهد التسويقي')).toHaveCount(0);

  const [sceneResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests/*/scene'),
    screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap(),
  ]);
  expect(sceneResponse.status).toBe(200);
  const previewImageAlt = 'معاينة المشهد التسويقي';
  await expect(screen.getByRole('img', previewImageAlt)).toBeVisible({ timeout: 10_000 });
  await expectImageLoaded(previewImageAlt);
  await expect(main.getByText('المشهد مرفق بالطلب وينتظر قرار المراجع المركزي.')).toBeVisible();

  await screen.getByRole('button', 'قائمة الحساب').tap();
  await screen.getByRole('menuitem', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('button', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });

  await onlineNavigation.getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await app.screenshot('online-review-queue-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('online-review-queue-ar-light-mobile');
  await browser.setViewport({ width: 1280, height: 800 });

  const reviewCard = () => main.getByRole('article').filter({ hasText: product });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  await app.screenshot('online-review-detail-ar-light-desktop');
  // #131: outside the link path the scene joins the proposed gallery with an explicit «إضافة إلى المعرض».
  const reviewImageAlt = `المشهد التسويقي للطلب ${requestNumber}`;
  await expect(reviewDialog.getByRole('img', reviewImageAlt)).toBeVisible();
  await expect.poll(() => imageIsLoaded(reviewImageAlt)).toBe(true);
  await expect(reviewDialog.getByLabel(`اعتماد المشهد وإضافته إلى معرض المنتج ${requestNumber}`)).toHaveCount(0);
  const reviewGallery = reviewDialog.getByRole('region', 'صور الطلب المرفوعة');
  await expect(reviewGallery.getByRole('article')).toHaveCount(1);
  const [sceneAddResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${requestId}/gallery/scene`),
    reviewDialog.getByRole('button', 'إضافة إلى المعرض').tap(),
  ]);
  expect(sceneAddResponse.status).toBe(200);
  await expect(reviewGallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  const sceneCard = reviewGallery.getByRole('article', 'صورة المنتج رقم 2');
  await expect(sceneCard.getByText('مشهد تسويقي')).toBeVisible();
  await expect(sceneCard.getByRole('button', 'تعيين كرئيسية')).toBeVisible();
  await expect(reviewDialog.getByRole('img', reviewImageAlt)).toHaveCount(0);
  await app.screenshot('online-review-scene-in-gallery-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  const reviewViewport = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(reviewViewport.scrollWidth).toBeLessThanOrEqual(reviewViewport.width);
  await app.screenshot('online-review-scene-in-gallery-ar-light-390');
  await browser.setViewport({ width: 1280, height: 800 });
  const [reviewResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${requestId}/review`),
    reviewDialog.getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(reviewResponse.status).toBe(200);
  const reviewedRequest = (await reviewResponse.json()).data.request;
  expect(reviewedRequest.proposal.marketing_scene.status).toBe('approved');
  expect(reviewedRequest.proposal.gallery.entries.filter((entry: { source: string }) => entry.source === 'marketing_scene')).toHaveLength(1);
  expect(reviewedRequest.proposal.gallery.entries.find((entry: { source: string }) => entry.source === 'marketing_scene').is_primary).toBe(false);
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
  await reviewCard().getByRole('button', /مراجعة الطلب/).tap();
  const approvedDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const approvedGallery = approvedDialog.getByRole('region', 'الصور المقترحة / المعتمدة');
  await expect(approvedGallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect(approvedGallery.getByText('مشهد تسويقي')).toBeVisible();
  await expect(approvedGallery.getByText('مضافة')).toHaveCount(0);
  await approvedDialog.getByRole('button', 'إغلاق').tap();

  // Linking keeps the existing card's gallery untouched (ADR 0008); only the link path keeps the scene checkbox.
  const secondNumber = secondRequest.data.request.number;
  const mirrorGallery = () => browser.evaluate(async () => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const mirror = products.find((item: { name: string }) => item.name === 'Mosaic Mirror');
    const response = await fetch(`/api/online-manager/products/${mirror.id}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images.map((image: { id: number; is_primary: boolean }) => ({ id: image.id, is_primary: image.is_primary }));
  });
  const mirrorBefore = await mirrorGallery();
  await main.getByRole('group', 'حالة الطلبات').getByRole('button', 'كل الحالات').tap();
  const secondCard = () => main.getByRole('article').filter({ hasText: secondNumber });
  await secondCard().getByRole('button', /مراجعة الطلب/).tap();
  const linkDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  await expect(linkDialog.getByRole('region', 'صور الطلب المرفوعة')).toBeVisible();
  await linkDialog.getByRole('button', /ربط بمنتج موجود/).tap();
  await expect(linkDialog.getByRole('region', 'صور الطلب المرفوعة')).toHaveCount(0);
  await linkDialog.getByRole('button', /Mosaic Mirror/).tap();
  const linkScene = linkDialog.getByLabel(`اعتماد المشهد وإضافته إلى معرض المنتج ${secondNumber}`);
  await expect(linkScene).not.toBeChecked();
  const [linkResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${secondRequest.data.request.id}/review`),
    linkDialog.getByRole('button', 'تأكيد الربط وإضافة الكمية').tap(),
  ]);
  expect(linkResponse.status).toBe(200);
  expect(await mirrorGallery()).toEqual(mirrorBefore);

  const customerProduct = await browser.evaluate(async (name: string) => {
    const response = await fetch('/api/customers/products', { headers: { Accept: 'application/json' } });
    const payload = await response.json();
    return payload.data.products.find((item: { name: string }) => item.name === name) ?? null;
  }, product);
  expect(customerProduct).not.toBeNull();
  expect(customerProduct.images).toHaveLength(2);
  expect(customerProduct.image).toBe(customerProduct.images[0]);
  expect(customerProduct.images.some((image: string) => image.includes('/api/scene/product-requests/'))).toBe(false);

  const directErrorStarted = deferred();
  const releaseDirectError = deferred();
  const directErrorHandled = deferred();
  const directSuccessReady = deferred();
  const releaseDirectSuccess = deferred();
  const directSuccessHandled = deferred();
  let directGenerationCount = 0;
  await browser.route('**/api/staff/scene/marketing', async (route) => {
    if (directGenerationCount++ === 0) {
      directErrorStarted.resolve();
      await releaseDirectError.promise;
      await route.fulfill({ status: 422, json: { message: 'Invalid theme.' } });
      directErrorHandled.resolve();
      return;
    }
    if (directGenerationCount === 2) {
      const response = await route.fetch();
      directSuccessReady.resolve();
      await releaseDirectSuccess.promise;
      await route.fulfill({ status: response.status, json: await response.json() });
      directSuccessHandled.resolve();
      return;
    }
    await route.continue();
  });

  await onlineNavigation.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const chooseProduct = async (name: string) => {
    await main.getByLabel('ابحث عن منتج').fill(name);
    await main.getByRole('option', new RegExp(name)).tap();
  };
  const chooseTheme = () => main.getByRole('button', 'اختيار النمط: دمشق القديمة').tap();
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  await chooseProduct('Mosaic Mirror');
  const productSearch = main.getByLabel('ابحث عن منتج');
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'ابحث عن منتج')).toBe(true);
  await productSearch.fill('Wooden Box');
  const woodenBoxOption = main.getByRole('option', /Wooden Box/);
  await expect(woodenBoxOption).toBeVisible();
  await woodenBoxOption.tap();
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await productSearch.fill('Mosaic Mirror');
  await expect(main.getByRole('option', /Mosaic Mirror/)).toBeVisible();
  await main.getByRole('option', /Mosaic Mirror/).tap();
  await productSearch.fill('Wooden Box');
  const keyboardOption = main.getByRole('option', /Wooden Box/);
  await expect(keyboardOption).toBeVisible();
  await productSearch.press('Tab');
  await browser.keyboard.press('Tab');
  expect(await browser.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('option');
  await browser.keyboard.press('Enter');
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await productSearch.fill('Mosaic Mirror');
  await expect(main.getByRole('option', /Mosaic Mirror/)).toBeVisible();
  await main.getByRole('option', /Mosaic Mirror/).tap();
  await productSearch.fill('Wooden Box');
  await expect(keyboardOption).toBeVisible();
  await main.getByRole('button', 'اختيار النمط: دمشق القديمة').focus();
  await expect(main.getByRole('listbox')).toHaveCount(0);
  await chooseTheme();
  await main.getByRole('button', 'توليد المشهد').tap();
  await waitForDeferred(directErrorStarted, 'manager direct scene request');
  await chooseProduct('Wooden Box');
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  await expect(main.getByRole('listbox')).toHaveCount(0);
  releaseDirectError.resolve();
  await waitForDeferred(directErrorHandled, 'manager direct stale-error response release');
  await expect(main.getByText('Wooden Box', { exact: true })).toBeVisible();
  const directTheme = main.getByRole('button', 'اختيار النمط: دمشق القديمة');
  await directTheme.tap();
  await expect(directTheme).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('alert')).toHaveCount(0);

  await onlineNavigation.getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await onlineNavigation.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  await chooseProduct('Mosaic Mirror');
  await chooseTheme();
  await main.getByRole('button', 'توليد المشهد').tap();
  await waitForDeferred(directSuccessReady, 'manager persisted direct scene response');
  await main.getByLabel('إلغاء اختيار المنتج').tap();
  releaseDirectSuccess.resolve();
  await waitForDeferred(directSuccessHandled, 'manager direct stale-success response release');
  await directTheme.tap();
  await expect(directTheme).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toHaveCount(0);

  await onlineNavigation.getByRole('button', 'إدارة المنتجات').tap();
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  await expect(main.getByRole('tab', 'مراجعة الطلبات', { exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  await onlineNavigation.getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  await chooseProduct('Mosaic Mirror');
  await chooseTheme();
  const [generatedResponse] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing'),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generatedResponse.status).toBe(200);
  const generated = await generatedResponse.json();
  expect(generated.id).toBeDefined();
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 10_000 });
  const [saveResponse] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${generated.id}/save`),
    main.getByRole('button', 'حفظ في معرض المنتج').tap(),
  ]);
  expect(saveResponse.status).toBe(200);

});
