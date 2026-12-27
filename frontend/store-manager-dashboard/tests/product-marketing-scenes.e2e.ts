import { openFromRail } from './support/staffShell.ts';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';
import { signInStaff, staffXsrfToken } from './support/staffSignIn';

// The theme the scene steps choose, by the names the scene service gives it.
const THEME = sceneTheme('old_damascus_wall');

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
  await expect(navigation.getByRole('link', 'إدارة المنتجات')).toBeVisible({ timeout: 15_000 });
  await openFromRail(screen, 'إدارة المنتجات');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();

  const intake = screen.getByRole('dialog');
  await intake.getByLabel('اسم المنتج').fill(product);
  await intake.getByLabel('المادة والمواصفات').fill('مزهرية خزفية بزخرفة شامية');
  await intake.getByLabel('السعر المقترح').fill('180');
  await intake.getByLabel('الكمية المتاحة').fill('2');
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
  await secondIntake.getByLabel('اسم المنتج').fill(otherProduct);
  await secondIntake.getByLabel('المادة والمواصفات').fill('وعاء خزفي بزخرفة شامية');
  await secondIntake.getByLabel('السعر المقترح').fill('140');
  await secondIntake.getByLabel('الكمية المتاحة').fill('2');
  await secondIntake.getByLabel('اختيار صور المعرض').setInputFiles('tests/fixtures/product-request.png');
  const [secondCreatedResponse] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests'),
    secondIntake.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(secondCreatedResponse.status).toBe(201);
  const secondRequest = await secondCreatedResponse.json();

  const requestCard = () => main.getByRole('row').filter({ hasText: product });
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

  await openFromRail(screen, 'توليد المشهد التسويقي');
  await expect(main.getByRole('heading', 'توليد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await screen.getByLabel('طلبك لإضافة منتج أو تعديل صورته').selectOption({ value: String(requestId) });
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

  await screen.getByRole('radio', `اختيار النمط: ${THEME.name_ar}`).tap();
  await screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap();
  await waitForDeferred(staleErrorStarted, 'branch scene request');
  await screen.getByLabel('طلبك لإضافة منتج أو تعديل صورته').selectOption({ value: String(secondRequest.data.request.id) });
  releaseStaleError.resolve();
  await waitForDeferred(staleErrorHandled, 'branch stale-error response release');
  const requestTheme = screen.getByRole('radio', `اختيار النمط: ${THEME.name_ar}`);
  await requestTheme.tap();
  await expect(requestTheme).toBeChecked();
  await expect(main.getByRole('alert')).toHaveCount(0);

  await screen.getByRole('button', 'توليد المشهد وإرفاقه بالطلب').tap();
  await waitForDeferred(staleSuccessReady, 'branch persisted scene response');
  await screen.getByLabel('طلبك لإضافة منتج أو تعديل صورته').selectOption({ value: String(requestId) });
  releaseStaleSuccess.resolve();
  await waitForDeferred(staleSuccessHandled, 'branch stale-success response release');
  await requestTheme.tap();
  await expect(requestTheme).toBeChecked();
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
  await app.screenshot('online-review-queue-ar-light-desktop');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await app.screenshot('online-review-queue-ar-light-mobile');
  await browser.setViewport({ width: 1280, height: 800 });

  const reviewCard = () => main.getByRole('row').filter({ hasText: product });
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
  await reviewCard().getByRole('button', product).tap();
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
  const secondCard = () => main.getByRole('row').filter({ hasText: secondNumber });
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

  // The online manager's «توليد المشهد التسويقي» (#280 design A, ticket #347): the catalog window works
  // from the keyboard, the source is locked while a scene is generated, an unsaved scene stays
  // with its own product when another one is chosen (#404), and a product's primary photo is saved to its gallery through the real backend.
  // The first generation waits until the test lets it through to the scene-generation stand-in.
  const generationStarted = deferred();
  const releaseGeneration = deferred();
  const generationHandled = deferred();
  let directGenerationCount = 0;
  await browser.route('**/api/staff/scene/marketing', async (route) => {
    if (directGenerationCount++ === 0) {
      generationStarted.resolve();
      await releaseGeneration.promise;
      await route.continue();
      generationHandled.resolve();
      return;
    }
    await route.continue();
  });

  await openFromRail(screen, 'توليد المشهد التسويقي');
  await expect(main.getByRole('heading', 'توليد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const activeElement = () => browser.evaluate(() => ({
    inDialog: Boolean(document.activeElement?.closest('[role="dialog"]')),
    role: document.activeElement?.getAttribute('role') ?? null,
    label: document.activeElement?.getAttribute('aria-label') ?? null,
    text: document.activeElement?.textContent?.trim() ?? '',
  }));
  // Focus stays inside the catalog window, Esc closes it and returns focus to its button, Enter picks.
  await main.getByRole('button', 'اختيار من الكتالوج').tap();
  const catalog = screen.getByRole('dialog', 'اختيار صورة من الكتالوج');
  await expect(catalog).toBeVisible();
  await expect.poll(async () => (await activeElement()).inDialog).toBe(true);
  const catalogSearch = catalog.getByLabel('البحث في الكتالوج');
  await catalogSearch.fill('Wooden Box');
  await expect(catalog.getByRole('option')).toHaveCount(1);
  await catalog.getByRole('button', 'إغلاق').focus();
  await browser.keyboard.press('Shift+Tab');
  expect(await activeElement()).toMatchObject({ inDialog: true, role: 'option' });
  await browser.keyboard.press('Tab');
  expect(await activeElement()).toMatchObject({ inDialog: true, label: 'إغلاق' });
  await browser.keyboard.press('Escape');
  await expect(catalog).toHaveCount(0);
  expect((await activeElement()).text).toBe('اختيار من الكتالوج');
  await browser.keyboard.press('Enter');
  await expect(catalog).toBeVisible();
  await catalogSearch.fill('Wooden Box');
  await catalogSearch.press('Tab');
  expect(await activeElement()).toMatchObject({ inDialog: true, role: 'option' });
  await browser.keyboard.press('Enter');
  await expect(catalog).toHaveCount(0);
  const strip = main.getByRole('group', 'صور المنتج المختار');
  await expect(strip.getByRole('button', /^#1/)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  expect((await activeElement()).text).toBe('تغيير من الكتالوج');
  const theme = main.getByRole('radio', new RegExp(THEME.name_ar));
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-checked', 'true');

  // While the scene is generated, the source, the catalog, `×` and the photos are locked.
  await main.getByRole('button', 'توليد المشهد').tap();
  await waitForDeferred(generationStarted, 'manager direct scene request');
  await expect(main.getByText('جارٍ إنشاء المشهد التسويقي…')).toBeVisible();
  await expect(main.getByRole('button', 'تغيير من الكتالوج')).toBeDisabled();
  await expect(main.getByRole('button', 'إزالة الصورة')).toBeDisabled();
  await expect(strip.getByRole('button', /^#1/)).toBeDisabled();
  await expect(strip.getByRole('button', 'رفع صورة جديدة للتوليد فقط')).toBeDisabled();
  releaseGeneration.resolve();
  await waitForDeferred(generationHandled, 'manager direct scene response release');
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });

  // Choosing another product keeps the scene that was paid for, under the name of its own product, until the
  // next one takes its place (#404). The new product's primary photo is the source.
  const mirrorListed = await browser.evaluate(async () => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    return (products.find((item: { name: string }) => item.name === 'Mosaic Mirror').images ?? []).length as number;
  });
  await main.getByRole('button', 'تغيير من الكتالوج').tap();
  await catalogSearch.fill('Mosaic Mirror');
  await catalog.getByRole('option', /Mosaic Mirror/).tap();
  if (mirrorListed > 1) await catalog.getByRole('listbox', 'Mosaic Mirror').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  const stage = main.getByRole('region', 'المعاينة');
  await expect(stage.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible();
  await expect(stage).toContainText('Wooden Box');
  const primaryIndex = mirrorBefore.findIndex((image: { is_primary: boolean }) => image.is_primary);
  await expect(strip.getByRole('button', /^#/).nth(primaryIndex)).toHaveAttribute('aria-pressed', 'true', { timeout: 10_000 });
  await expect(main.getByRole('button', 'توليد مشهد آخر')).toBeEnabled({ timeout: 10_000 });
  const [generatedResponse] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing'),
    main.getByRole('button', 'توليد مشهد آخر').tap(),
  ]);
  expect(generatedResponse.status).toBe(200);
  const generated = await generatedResponse.json();
  expect(generated.id).toBeDefined();
  await expect(stage.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 10_000 });
  await expect(stage).toContainText('Mosaic Mirror');
  const [saveResponse] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${generated.id}/save`),
    main.getByRole('button', 'حفظ في معرض المنتج').tap(),
  ]);
  expect(saveResponse.status).toBe(200);
  await expect(main.getByText('تم الحفظ في المعرض', { exact: true })).toBeVisible({ timeout: 10_000 });
  const mirrorAfter = await mirrorGallery();
  expect(mirrorAfter).toHaveLength(mirrorBefore.length + 1);
  expect(mirrorAfter.find((image: { is_primary: boolean }) => image.is_primary)?.id).toBe(mirrorBefore[primaryIndex].id);
  await browser.unroute('**/api/staff/scene/marketing');
});

const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;
const PENDING_SAVE = {
  status: 503,
  json: { ok: false, publication_pending: true, error_code: 'scene.publication_pending', message: 'اعتُمد المشهد، لكن تعذّر نشره في معرض المنتج الآن. أعد محاولة النشر بعد قليل.' },
};

async function noHorizontalScroll(browser) {
  return browser.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

test('the branch and direct scene pages work in English dark at 390×844 and retry a pending publication once', async ({ app, screen, browser }) => {
  const manager = credentials.user('manager');
  const onlineManager = credentials.user('online');
  const main = screen.getByRole('main');
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/staff/login');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'en');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'dark');
  });
  await browser.clearCookies();
  await signInStaff({ app, browser, screen }, manager);

  // Path B: a branch request with a photo, created through the branch API.
  const productName = `E2E EN Scene Lamp ${Date.now()}`;
  const requestId = await browser.evaluate(async ([name, token]: [string, string]) => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas context.');
    context.fillStyle = '#c8a45a';
    context.fillRect(0, 0, 64, 48);
    const photo = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No PNG.'))), 'image/png'));
    const body = new FormData();
    body.append('type', 'addition');
    body.append('name', name);
    body.append('details', 'Damascene brass lamp');
    body.append('price', '150');
    body.append('quantity', '1');
    body.append('images[]', photo, 'lamp.png');
    const response = await fetch('/api/store-manager/product-requests', { method: 'POST', body, credentials: 'same-origin', headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } });
    if (response.status !== 201) throw new Error(`Request creation answered ${response.status}`);
    return (await response.json()).data.request.id as number;
  }, [productName, await staffXsrfToken(browser)]);

  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');
  await openFromRail(screen, 'Marketing Scene');
  await expect(main.getByRole('heading', 'Marketing Scene', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await main.getByLabel('Your request to add a product or change its photo').selectOption({ value: String(requestId) });
  await expect(main.getByText('The scene is generated from the request\'s proposed primary photo.')).toBeVisible();
  await main.getByRole('radio', `Choose theme: ${THEME.name_en}`).tap();
  const [branchScene] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests/*/scene'),
    main.getByRole('button', 'Generate Scene and Attach to Request').tap(),
  ]);
  expect(branchScene.status).toBe(200);
  await expect(main.getByRole('img', 'Marketing scene preview')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('The scene is attached to the request and awaits the central reviewer\'s decision.')).toBeVisible();
  const branchText = await main.textContent() ?? '';
  expect(ARABIC_INDIC_DIGITS.test(branchText)).toBe(false);
  expect(branchText).not.toContain('[object Object]');
  expect(await noHorizontalScroll(browser)).toBe(true);
  await browser.evaluate(() => document.querySelector('img[alt="Marketing scene preview"]')?.scrollIntoView({ block: 'center' }));
  await app.screenshot('branch-scene-en-dark-390');

  // The online manager's page (#280 design A, ticket #347): a pending publication keeps the scene,
  // leaves the gallery as it was, and its retry publishes the same draft once.
  await browser.setViewport({ width: 1280, height: 800 });
  await browser.clearCookies();
  await signInStaff({ app, browser, screen }, onlineManager);
  const gallery = () => browser.evaluate(async () => {
    const products = (await (await fetch('/api/online-manager/products', { headers: { Accept: 'application/json' } })).json()).data.products;
    const box = products.find((item: { name: string }) => item.name === 'Wooden Box');
    const response = await fetch(`/api/online-manager/products/${box.id}/images`, { headers: { Accept: 'application/json' } });
    return { id: box.id as number, listed: (box.images ?? []).length as number, images: (await response.json()).data.images as { source: string; is_primary: boolean }[] };
  });
  const before = await gallery();
  await openFromRail(screen, 'Marketing Scene');
  await expect(main.getByRole('heading', 'Marketing Scene', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.setViewport({ width: 390, height: 844 });
  await main.getByRole('button', 'Choose from Catalog').tap();
  const catalog = screen.getByRole('dialog', 'Choose a Photo from the Catalog');
  await catalog.getByLabel('Search catalog').fill('Wooden Box');
  const option = catalog.getByRole('option', /Wooden Box/);
  await expect(option).toContainText('Handmade Decor');
  await option.tap();
  if (before.listed > 1) await catalog.getByRole('listbox', 'Wooden Box').getByRole('option').nth(0).tap();
  await expect(catalog).toHaveCount(0);
  await main.getByRole('group', 'Selected product photos').getByRole('button', 'Upload a new photo for generation only').setInputFiles('tests/fixtures/product-request.png');
  const theme = main.getByRole('radio', new RegExp(THEME.name_en));
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-checked', 'true');
  await main.getByRole('button', 'Generate Scene').tap();
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible({ timeout: 15_000 });

  const pendingSaves: string[] = [];
  await browser.route('**/api/staff/scene/marketing/*/save', (route) => {
    pendingSaves.push(route.request.url);
    return route.fulfill(PENDING_SAVE);
  });
  await main.getByRole('button', 'Save to Product Gallery').tap();
  const pending = main.getByText('The scene is approved but waiting to publish to the product gallery. Its image is kept for a retry.').first();
  await expect(pending).toBeVisible();
  await expect(main.getByRole('button', 'Clear preview')).toHaveCount(0);
  await expect(main.getByRole('img', 'Generated marketing scene')).toBeVisible();
  expect(pendingSaves).toHaveLength(1);
  expect((await gallery()).images).toHaveLength(before.images.length);
  expect(ARABIC_INDIC_DIGITS.test(await main.textContent() ?? '')).toBe(false);
  expect(await noHorizontalScroll(browser)).toBe(true);
  await app.screenshot('direct-scene-publication-pending-en-dark-390');
  await browser.unroute('**/api/staff/scene/marketing/*/save');
  const [retried] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing/*/save'),
    main.getByRole('button', 'Retry Scene Publishing').tap(),
  ]);
  expect(retried.status).toBe(200);
  // The retry publishes the same draft.
  expect(retried.url).toBe(pendingSaves[0]);
  await expect(main.getByText('Saved to Gallery', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByRole('region', 'Notifications').getByRole('alert').filter({ hasText: 'The scene was saved to the product gallery.' })).toBeVisible();
  const after = await gallery();
  expect(after.images).toHaveLength(Math.max(before.images.length, 1) + 1);
  const scenes = after.images.filter((image) => image.source === 'marketing_scene');
  expect(scenes.length).toBe(before.images.filter((image) => image.source === 'marketing_scene').length + 1);
  expect(scenes.every((image) => !image.is_primary)).toBe(true);
});
