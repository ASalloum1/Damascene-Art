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
  await main.getByRole('button', 'إضافة صنف جديد').tap();

  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم الصنف').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('مزهرية خزفية بزخرفة شامية');
  await intake.getByLabel('السعر المقترح').fill('180');
  await intake.getByLabel('الكمية الواردة').fill('2');
  await intake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  const [createdResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    intake.getByRole('button', 'إرسال للمراجعة').tap(),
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
  await main.getByRole('button', 'المنتجات').tap();
  await main.getByRole('button', 'إضافة صنف جديد').tap();
  const secondIntake = screen.getByRole('dialog');
  await secondIntake.getByLabel('اسم الصنف').fill(otherProduct);
  await secondIntake.getByLabel('المادة والمواصفات').fill('وعاء خزفي بزخرفة شامية');
  await secondIntake.getByLabel('السعر المقترح').fill('140');
  await secondIntake.getByLabel('الكمية الواردة').fill('2');
  await secondIntake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  const [secondCreatedResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    secondIntake.getByRole('button', 'إرسال للمراجعة').tap(),
  ]);
  expect(secondCreatedResponse.status).toBe(201);
  const secondRequest = await secondCreatedResponse.json();

  const requestCard = () => main.getByRole('article').filter({ hasText: product });
  const imageIsLoaded = (alt: string) => browser.evaluate((label: string) => {
    const image = Array.from(document.images).find((item) => item.alt === label);
    return Boolean(image?.complete && image.naturalWidth > 0);
  }, alt);
  await expect(requestCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });

  await navigation.getByRole('button', 'مشهد تسويقي').tap();
  await expect(main.getByRole('heading', 'إرفاق مشهد تسويقي بطلب المنتج', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('طلب المنتج').selectOption({ value: String(requestId) });
  const sourceImageAlt = 'صورة المنتج المرفقة بالطلب';
  await expect(screen.getByRole('img', sourceImageAlt)).toBeVisible();
  await expect.poll(() => imageIsLoaded(sourceImageAlt)).toBe(true);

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
  await expect.poll(() => imageIsLoaded(previewImageAlt)).toBe(true);
  await expect(main.getByText('المشهد مرفق بالطلب وينتظر قرار المراجع المركزي.')).toBeVisible();

  await screen.getByRole('button', 'تسجيل الخروج').tap();
  await expect(screen.getByRole('heading', 'دخول المدراء')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('البريد الإلكتروني').fill(onlineManager.username);
  await main.getByLabel('كلمة المرور').fill(onlineManager.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();

  const onlineNavigation = screen.getByRole('navigation', 'القائمة الرئيسية');
  await expect(onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات')).toBeVisible({ timeout: 15_000 });

  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'مراجعة طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });

  const reviewCard = () => main.getByRole('article').filter({ hasText: product });
  await expect(reviewCard().getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  const reviewImageAlt = `المشهد التسويقي للطلب ${requestNumber}`;
  await expect(reviewCard().getByRole('img', reviewImageAlt)).toBeVisible();
  await expect.poll(() => imageIsLoaded(reviewImageAlt)).toBe(true);
  const [galleryResponse, refreshedRequestsResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${requestId}/gallery/scene`),
    browser.waitForResponse('**/api/online-manager/product-requests'),
    reviewCard().getByRole('button', 'إضافة المشهد إلى المعرض المقترح').tap(),
  ]);
  expect(galleryResponse.status).toBe(200);
  const galleryUpdate = await galleryResponse.json();
  expect(galleryUpdate.data.request.proposal.gallery.entries.filter((entry: { removed: boolean }) => !entry.removed)).toHaveLength(2);
  expect(refreshedRequestsResponse.status).toBe(200);
  const refreshedRequests = await refreshedRequestsResponse.json();
  expect(refreshedRequests.data.requests.find((entry: { id: number }) => entry.id === requestId)?.proposal.gallery.entries.filter((entry: { removed: boolean }) => !entry.removed)).toHaveLength(2);
  await expect(reviewCard().getByRole('region', 'مراجعة المعرض المقترح').getByRole('listitem')).toHaveCount(2);
  const [reviewResponse] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/product-requests/${requestId}/review`),
    reviewCard().getByRole('button', 'اعتماد الإضافة').tap(),
  ]);
  expect(reviewResponse.status).toBe(200);
  const reviewedRequest = (await reviewResponse.json()).data.request;
  expect(reviewedRequest.proposal.marketing_scene.status).toBe('approved');
  expect(reviewedRequest.proposal.gallery.entries.filter((entry: { source: string }) => entry.source === 'marketing_scene')).toHaveLength(1);
  expect(reviewedRequest.proposal.gallery.entries.find((entry: { source: string }) => entry.source === 'marketing_scene').is_primary).toBe(false);
  await expect(reviewCard().getByText('تم الاعتماد')).toBeVisible({ timeout: 10_000 });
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

  await onlineNavigation.getByRole('button', 'مشهد تسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const chooseProduct = async (name: string) => {
    await main.getByLabel('ابحث عن منتج').fill(name);
    await main.getByRole('option', new RegExp(name)).tap();
  };
  const chooseTheme = () => main.getByRole('button', 'اختيار النمط: دمشق القديمة').tap();
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  await chooseProduct('Mosaic Mirror');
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

  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'مراجعة طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await onlineNavigation.getByRole('button', 'مشهد تسويقي').tap();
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

  await onlineNavigation.getByRole('button', 'مراجعة طلبات المنتجات').tap();
  await expect(main.getByRole('heading', 'مراجعة طلبات المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await onlineNavigation.getByRole('button', 'مشهد تسويقي').tap();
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
