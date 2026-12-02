import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

test('an admin creates and edits a primary-first product gallery', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Gallery ${Date.now()}`;

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?gallery-preferences=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/?gallery-preferences=arabic-light');

  const navigation = screen.getByRole('navigation');
  await navigation.getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج').tap();

  await main.getByLabel('اسم المنتج').fill(productName);
  const store = main.getByLabel('اسم المتجر');
  await store.selectOption({ index: 1 });
  const category = main.getByLabel('التصنيف');
  await category.selectOption({ index: 1 });
  await main.getByLabel('السعر').fill('145');
  await main.getByLabel('الكمية').fill('4');
  await main.getByLabel('صور المنتج').setInputFiles([
    'tests/fixtures/product-request.png',
    'tests/fixtures/product-request.png',
  ]);

  const [createResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/products'),
    main.getByRole('button', 'إضافة المنتج').tap(),
  ]);
  expect(createResponse.status).toBe(201);
  const created = await createResponse.json();
  const productId = created.data.product.id as number;
  const initialGallery = await browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return response.json();
  }, productId);
  expect(initialGallery.data.images).toHaveLength(2);
  expect(initialGallery.data.images[0].is_primary).toBe(true);
  expect(created.data.product.image).toBe(initialGallery.data.images[0].image_url);

  const row = () => main.getByRole('row').filter({ hasText: productName });
  await expect(row()).toBeVisible({ timeout: 10_000 });
  await row().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل').tap();

  const gallery = screen.getByRole('region', 'معرض صور المنتج');
  await expect(gallery).toHaveAttribute('lang', 'ar');
  await expect(gallery).toHaveAttribute('data-auth-theme', 'light');
  await expect(gallery.getByRole('listitem')).toHaveCount(2, { timeout: 10_000 });
  const loadedGalleryImages = await browser.evaluate(async () => {
    const images = [...document.querySelectorAll('[aria-labelledby^="gallery-title-"] img')];
    await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
    return images.filter((image) => image.complete && image.naturalWidth > 0).length;
  });
  expect(loadedGalleryImages).toBeGreaterThan(0);

  await browser.setViewport({ width: 390, height: 844 });
  await gallery.getByLabel('إضافة صور').setInputFiles('tests/fixtures/product-request.png');
  await expect(gallery.getByRole('listitem')).toHaveCount(3, { timeout: 10_000 });
  const addedGallery = await browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return response.json();
  }, productId);

  const original = initialGallery.data.images[0];
  const nextPrimary = initialGallery.data.images[1];
  const addedImage = addedGallery.data.images[2];
  await gallery.getByRole('listitem').nth(1).getByRole('button', 'اجعلها أساسية').tap();
  await expect(gallery.getByRole('listitem').nth(0)).toContainText('أساسية');
  await gallery.getByLabel('نقل الصورة 3 للأعلى').tap();

  const reordered = await browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return response.json();
  }, productId);
  expect(reordered.data.images.map((image: { id: number }) => image.id)).toEqual([
    nextPrimary.id,
    addedImage.id,
    original.id,
  ]);
  expect(reordered.data.images[0].is_primary).toBe(true);

  const replacement = reordered.data.images[1];
  await gallery.getByRole('listitem').nth(0).getByRole('button', 'حذف').tap();
  await gallery.getByLabel('اختر صورة بديلة لتكون أساسية').selectOption({ value: String(replacement.id) });
  await gallery.getByRole('button', 'حذف الصورة').tap();
  await expect(gallery.getByRole('listitem')).toHaveCount(2, { timeout: 10_000 });

  const finalState = await browser.evaluate(async (id: number) => {
    const [galleryResponse, productResponse] = await Promise.all([
      fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } }),
      fetch(`/api/admin/products/${id}`, { headers: { Accept: 'application/json' } }),
    ]);
    return { gallery: await galleryResponse.json(), product: await productResponse.json() };
  }, productId);
  expect(finalState.gallery.data.images[0].id).toBe(replacement.id);
  expect(finalState.gallery.data.images[0].is_primary).toBe(true);
  expect(finalState.product.data.product.image).toBe(finalState.gallery.data.images[0].image_url);
  const mobile = await browser.evaluate(() => ({ width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(mobile.scrollWidth).toBeLessThanOrEqual(mobile.width);
});

test('an admin explicitly adds a generated scene without promoting it to primary', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const draftId = '8b8b88a2-0da3-4d7d-83cc-33e77aaec1ea';
  const generatedPreview = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/zX8AAAAASUVORK5CYII=';

  await browser.setViewport({ width: 1440, height: 900 });
  await app.open('/?gallery-scene-preferences=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/?gallery-scene-preferences=arabic-light');

  const product = await browser.evaluate(async () => {
    const response = await fetch('/api/admin/products', { headers: { Accept: 'application/json' } });
    const products = (await response.json()).data.products;
    const product = products.find((item: { name: string }) => item.name === 'E2E Scene Gallery Product');
    if (!product) throw new Error('The E2E scene gallery fixture is missing.');
    const galleryResponse = await fetch(`/api/admin/products/${product.id}/images`, { headers: { Accept: 'application/json' } });
    return { product, gallery: (await galleryResponse.json()).data.images };
  });
  expect(product.gallery).toHaveLength(1);
  expect(product.gallery[0].is_primary).toBe(true);

  await browser.route('**/api/staff/scene/themes', (route) => route.fulfill({
    status: 200,
    json: { themes: [{ id: 'damascus', name_en: 'Old Damascus', name_ar: 'دمشق القديمة' }] },
  }));
  await browser.route('**/api/staff/scene/marketing', (route) => route.fulfill({
    status: 200,
    json: { id: draftId, image_url: generatedPreview },
  }));

  await screen.getByRole('navigation').getByRole('button', 'مشهد تسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('ابحث عن منتج').fill('E2E Scene Gallery Product');
  await main.getByRole('option', /E2E Scene Gallery Product/).tap();
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles('tests/fixtures/product-request.png');
  const theme = main.getByRole('button', 'اختيار النمط: دمشق القديمة');
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 10_000 });

  const beforeExplicitAdd = await browser.evaluate(async (productId: number) => {
    const response = await fetch(`/api/admin/products/${productId}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images;
  }, product.product.id);
  expect(beforeExplicitAdd).toHaveLength(1);
  expect(beforeExplicitAdd[0].id).toBe(product.gallery[0].id);

  const [saveResponse] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${draftId}/save`),
    main.getByRole('button', 'حفظ في معرض المنتج').tap(),
  ]);
  expect(saveResponse.status).toBe(200);
  await expect(main.getByRole('status')).toContainText('تم حفظ المشهد في معرض المنتج');

  const persisted = await browser.evaluate(async (productId: number) => {
    const [galleryResponse, productResponse] = await Promise.all([
      fetch(`/api/admin/products/${productId}/images`, { headers: { Accept: 'application/json' } }),
      fetch(`/api/admin/products/${productId}`, { headers: { Accept: 'application/json' } }),
    ]);
    return {
      gallery: (await galleryResponse.json()).data.images,
      product: (await productResponse.json()).data.product,
    };
  }, product.product.id);

  expect(persisted.gallery).toHaveLength(2);
  expect(persisted.gallery[0].id).toBe(product.gallery[0].id);
  expect(persisted.gallery[0].is_primary).toBe(true);
  expect(persisted.gallery[1].source).toBe('marketing_scene');
  expect(persisted.gallery[1].is_primary).toBe(false);
  expect(persisted.product.image).toBe(product.gallery[0].image_url);
});
