import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

// Spec #131: the approved #98 gallery (design A, `prototype/product-multi-images` @ e13c4f18) in the Admin
// direct-add window and the «تعديل البطاقة» window. Staff order is kept as arranged and the primary is
// independent of position; deleting the primary promotes the first remaining photo; the upload card is last.
const FIXTURE = 'tests/fixtures/gallery-landscape.png';
const SCENE_PAGE_FIXTURE = 'tests/fixtures/product-request.png';
const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;

type GalleryRow = { id: number; is_primary: boolean; source: string; image_url: string; sort_order: number };

async function setPreferences(app, browser, language: 'ar' | 'en', theme: 'light' | 'dark', marker: string) {
  await app.open(`/?gallery-preferences=${marker}-initial`);
  await browser.evaluate(([lang, mode]: string[]) => {
    localStorage.setItem('damascene.auth.staff.language.v1', lang);
    localStorage.setItem('damascene.auth.staff.theme.v1', mode);
  }, [language, theme]);
  await app.open(`/?gallery-preferences=${marker}`);
}

async function readGallery(browser, productId: number): Promise<{ images: GalleryRow[]; mirror: string | null }> {
  return browser.evaluate(async (id: number) => {
    const [galleryResponse, productResponse] = await Promise.all([
      fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } }),
      fetch(`/api/admin/products/${id}`, { headers: { Accept: 'application/json' } }),
    ]);
    return {
      images: (await galleryResponse.json()).data.images,
      mirror: (await productResponse.json()).data.product.image,
    };
  }, productId);
}

async function primaryByOrder(browser, productId: number) {
  return (await readGallery(browser, productId)).images.map((image) => [image.id, image.is_primary]);
}

/** The upload card is the grid's final item, after every photo card. */
async function uploadCardIsLast(browser, regionName: string) {
  return browser.evaluate((name: string) => {
    const region = [...document.querySelectorAll('section[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    const grid = region?.querySelector('article')?.parentElement;
    const last = grid?.lastElementChild;
    return Boolean(last && last.tagName !== 'ARTICLE' && last.getAttribute('role') === 'button');
  }, regionName);
}

/** Lets the window's open animation finish and scrolls a region to the top before an evidence screenshot. */
async function settleOn(browser, regionName: string) {
  await browser.evaluate(async (name: string) => {
    const region = [...document.querySelectorAll('section[aria-label]')].find((node) => node.getAttribute('aria-label') === name);
    region?.scrollIntoView({ block: 'start' });
    await new Promise((resolve) => { setTimeout(resolve, 450); });
  }, regionName);
}

/** The open lightbox shows the full photo at a real size, not just its thumbnails. */
async function lightboxImageWidth(browser) {
  return browser.evaluate(async () => {
    const dialog = [...document.querySelectorAll('[role="dialog"]')].at(-1);
    const image = [...(dialog?.querySelectorAll('img') ?? [])].find((node) => !node.closest('button'));
    await new Promise((resolve) => { setTimeout(resolve, 450); });
    await image?.decode().catch(() => undefined);
    return image ? image.getBoundingClientRect().width : 0;
  });
}

async function noHorizontalScroll(browser) {
  return browser.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return document.documentElement.scrollWidth <= document.documentElement.clientWidth
      && (!dialog || dialog.scrollWidth <= dialog.clientWidth + 1);
  });
}

test('an admin adds a card with an ordered gallery and manages its photos and scene in the edit window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Gallery ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'arabic-light');

  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة صنف جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  const upload = draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار');

  // The 1-photo minimum is enforced before anything is sent.
  await intake.getByLabel('اسم الصنف').fill(productName);
  await intake.getByLabel('السعر المعتمد').fill('145');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس دمشقي');
  await intake.getByLabel('الكمية').fill('4');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي · مستودع' });
  await intake.getByRole('button', 'إضافة واعتماد مباشرة').tap();
  await expect(intake.getByRole('alert')).toContainText('أضف صورة واحدة على الأقل');

  await upload.setInputFiles([FIXTURE, FIXTURE, FIXTURE]);
  await expect(draft.getByRole('article')).toHaveCount(3);
  await expect(draft).toContainText('3 / 5');
  expect(await uploadCardIsLast(browser, 'صور المنتج')).toBe(true);
  await expect(draft.getByRole('article', 'صورة المنتج رقم 1')).toContainText('رئيسية');

  // Set photo 2 as primary: it stays second. Then move photo 3 earlier: the primary moves to position 3.
  await draft.getByRole('article', 'صورة المنتج رقم 2').getByRole('button', 'تعيين كرئيسية').tap();
  await expect(draft.getByRole('article', 'صورة المنتج رقم 2')).toContainText('الصورة الأساسية');
  await expect(draft.getByRole('article', 'صورة المنتج رقم 1')).not.toContainText('الصورة الأساسية');
  await draft.getByRole('button', 'تقديم الصورة 3').tap();
  await expect(draft.getByRole('article', 'صورة المنتج رقم 3')).toContainText('الصورة الأساسية');

  // Lightbox from a card.
  await draft.getByRole('button', 'معاينة مكبّرة للصورة 1').tap();
  const lightbox = screen.getByRole('dialog', `معاينة صور: ${productName}`);
  await expect(lightbox).toBeVisible();
  expect(await lightboxImageWidth(browser)).toBeGreaterThan(200);
  await lightbox.getByRole('button', 'الصورة التالية').tap();
  await lightbox.getByRole('button', 'إغلاق المعاينة').tap();
  await expect(lightbox).toHaveCount(0);
  expect(ARABIC_INDIC_DIGITS.test(await draft.textContent() ?? '')).toBe(false);
  await settleOn(browser, 'صور المنتج');
  await app.screenshot('direct-add-ar-light-1280');
  await browser.setViewport({ width: 390, height: 844 });
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleOn(browser, 'صور المنتج');
  await app.screenshot('direct-add-ar-light-390');
  await browser.setViewport({ width: 1280, height: 900 });

  const [createResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add'),
    intake.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(createResponse.status).toBe(201);
  const productId = (await createResponse.json()).data.request.resolved_product.id as number;
  const created = await readGallery(browser, productId);
  expect(created.images).toHaveLength(3);
  expect(created.images.map((image) => image.is_primary)).toEqual([false, false, true]);
  expect(created.mirror).toBe(created.images[2].image_url);
  const [first, second, third] = created.images.map((image) => image.id);

  // The «تعديل البطاقة» window edits the saved gallery at once.
  const row = () => main.getByRole('row').filter({ hasText: productName });
  await expect(row()).toBeVisible({ timeout: 10_000 });
  await row().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل البطاقة').tap();
  const edit = screen.getByRole('dialog', `تعديل البطاقة: ${productName}`);
  const gallery = edit.getByRole('region', 'إدارة صور المنتج');
  await expect(gallery.getByRole('article')).toHaveCount(3, { timeout: 10_000 });
  await expect(gallery).toHaveAttribute('lang', 'ar');
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 3')).toContainText('الصورة الأساسية');
  expect(await uploadCardIsLast(browser, 'إدارة صور المنتج')).toBe(true);
  await settleOn(browser, 'إدارة صور المنتج');
  await app.screenshot('edit-card-ar-light-1280');

  await gallery.getByRole('article', 'صورة المنتج رقم 1').getByRole('button', 'تعيين كرئيسية').tap();
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[first, true], [second, false], [third, false]]);
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 1')).toContainText('الصورة الأساسية');

  await gallery.getByRole('button', 'تأخير الصورة 1').tap();
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[second, false], [first, true], [third, false]]);
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 2')).toContainText('الصورة الأساسية');

  // Deleting the primary promotes the first remaining photo by order.
  await expect(gallery.getByRole('button', 'حذف الصورة 2')).toBeEnabled();
  await gallery.getByRole('button', 'حذف الصورة 2').tap();
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await expect.poll(() => primaryByOrder(browser, productId)).toEqual([[second, true], [third, false]]);
  const promoted = await readGallery(browser, productId);
  expect(promoted.mirror).toBe(promoted.images[0].image_url);

  // «مشهد تسويقي»: generate, preview, then add explicitly; the primary does not change.
  const scene = edit.getByRole('region', 'مشهد تسويقي');
  await scene.getByRole('button', 'توليد المشهد').tap();
  await expect(scene.getByRole('img', 'معاينة المشهد التسويقي المقترح')).toBeVisible({ timeout: 15_000 });
  expect((await readGallery(browser, productId)).images).toHaveLength(2);
  await scene.getByRole('button', 'إضافة إلى المعرض').tap();
  await expect(scene.getByRole('button', 'مضافة إلى المعرض')).toBeDisabled({ timeout: 10_000 });
  await expect(gallery.getByRole('article')).toHaveCount(3, { timeout: 10_000 });
  await expect(gallery.getByRole('article', 'صورة المنتج رقم 3')).toContainText('مشهد تسويقي');
  const withScene = await readGallery(browser, productId);
  expect(withScene.images.map((image) => [image.id === second, image.is_primary, image.source])).toEqual([
    [true, true, 'uploaded'],
    [false, false, 'uploaded'],
    [false, false, 'marketing_scene'],
  ]);
  expect(withScene.mirror).toBe(withScene.images[0].image_url);
  expect(ARABIC_INDIC_DIGITS.test(await edit.textContent() ?? '')).toBe(false);
  await app.screenshot('edit-card-scene-ar-light-1280');

  await browser.setViewport({ width: 390, height: 844 });
  await expect(gallery).toBeVisible();
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleOn(browser, 'إدارة صور المنتج');
  await app.screenshot('edit-card-ar-light-390');

  // The details window shows the saved gallery read-only, the primary first.
  await browser.setViewport({ width: 1280, height: 900 });
  await edit.getByRole('button', 'إغلاق').first().tap();
  await expect(edit).toHaveCount(0);
  await row().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'عرض الصنف').tap();
  const details = screen.getByRole('dialog', productName);
  await expect(details.getByRole('button', 'تكبير صورة الصنف')).toContainText('الأساسية', { timeout: 10_000 });
  await expect.poll(() => browser.evaluate(() => document.querySelectorAll('[aria-label="معرض صور الصنف"] button').length)).toBe(3);
  await browser.evaluate(() => new Promise((resolve) => { setTimeout(resolve, 450); }));
  await app.screenshot('details-ar-light-1280');
});

test('the gallery windows work in English dark at 390×844', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const productName = `E2E Gallery EN ${Date.now()}`;
  await browser.setViewport({ width: 1280, height: 900 });
  await setPreferences(app, browser, 'en', 'dark', 'english-dark');
  await expect.poll(() => browser.evaluate(() => document.body.dataset.authTheme)).toBe('dark');

  await screen.getByRole('navigation').getByRole('button', 'Products').tap();
  await main.getByRole('button', 'Add Product', { exact: true }).tap();
  await browser.setViewport({ width: 390, height: 844 });
  const intake = screen.getByRole('dialog', 'Add New Product');
  const draft = intake.getByRole('region', 'Product Photos');
  await expect(draft).toHaveAttribute('dir', 'ltr');
  await draft.getByRole('button', 'Upload product photos by dragging or clicking').setInputFiles([FIXTURE, FIXTURE]);
  await expect(draft.getByRole('article')).toHaveCount(2);
  await expect(draft).toContainText('2 / 5');
  expect(await uploadCardIsLast(browser, 'Product Photos')).toBe(true);
  await draft.getByRole('article', 'Product photo 2').getByRole('button', 'Set as Primary').tap();
  await expect(draft.getByRole('article', 'Product photo 2')).toContainText('Primary Photo');
  await intake.getByLabel('Product name').fill(productName);
  await intake.getByLabel('Approved price').fill('90');
  await intake.getByLabel('Material and specifications').fill('Damascene brass');
  await intake.getByLabel('Quantity').fill('2');
  expect(await noHorizontalScroll(browser)).toBe(true);
  await settleOn(browser, 'Product Photos');
  await app.screenshot('direct-add-en-dark-390');
  await browser.setViewport({ width: 1280, height: 900 });
  await settleOn(browser, 'Product Photos');
  await app.screenshot('direct-add-en-dark-1280');

  const [createResponse] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add'),
    intake.getByRole('button', 'Add & Approve Now').tap(),
  ]);
  expect(createResponse.status).toBe(201);
  const productId = (await createResponse.json()).data.request.resolved_product.id as number;
  const created = await readGallery(browser, productId);
  expect(created.images.map((image) => image.is_primary)).toEqual([false, true]);

  await browser.setViewport({ width: 1280, height: 900 });
  const row = () => main.getByRole('row').filter({ hasText: productName });
  await expect(row()).toBeVisible({ timeout: 10_000 });
  await row().getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'Edit Card').tap();
  const edit = screen.getByRole('dialog', `Edit Card: ${productName}`);
  const gallery = edit.getByRole('region', 'Manage Product Photos');
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await settleOn(browser, 'Manage Product Photos');
  await app.screenshot('edit-card-en-dark-1280');
  await browser.setViewport({ width: 390, height: 844 });
  await expect(gallery).toHaveAttribute('lang', 'en');
  await expect(gallery.getByRole('article', 'Product photo 2')).toContainText('Primary Photo');
  await expect(edit.getByRole('region', 'Marketing Scene')).toBeVisible();
  expect(await noHorizontalScroll(browser)).toBe(true);
  expect(ARABIC_INDIC_DIGITS.test(await edit.textContent() ?? '')).toBe(false);
  await settleOn(browser, 'Manage Product Photos');
  await app.screenshot('edit-card-en-dark-390');

  await gallery.getByRole('button', 'Open full preview for photo 2').tap();
  const lightbox = screen.getByRole('dialog', `Photo preview: ${productName}`);
  await expect(lightbox).toBeVisible();
  expect(await lightboxImageWidth(browser)).toBeGreaterThan(200);
  await app.screenshot('lightbox-en-dark-390');
  await lightbox.getByRole('button', 'Close preview').tap();
  await expect(lightbox).toHaveCount(0);
});

test('an admin explicitly adds a generated scene without promoting it to primary', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const draftId = '8b8b88a2-0da3-4d7d-83cc-33e77aaec1ea';
  const generatedPreview = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/zX8AAAAASUVORK5CYII=';

  await browser.setViewport({ width: 1440, height: 900 });
  await setPreferences(app, browser, 'ar', 'light', 'scene-arabic-light');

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

  await screen.getByRole('navigation').getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('ابحث عن منتج').fill('E2E Scene Gallery Product');
  await main.getByRole('option', /E2E Scene Gallery Product/).tap();
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles(SCENE_PAGE_FIXTURE);
  const theme = main.getByRole('button', 'اختيار النمط: دمشق القديمة');
  await theme.tap();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await main.getByRole('button', 'توليد المشهد').tap();
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 10_000 });

  const beforeExplicitAdd = await readGallery(browser, product.product.id);
  expect(beforeExplicitAdd.images).toHaveLength(1);
  expect(beforeExplicitAdd.images[0].id).toBe(product.gallery[0].id);

  const [saveResponse] = await Promise.all([
    browser.waitForResponse(`**/api/staff/scene/marketing/${draftId}/save`),
    main.getByRole('button', 'حفظ في معرض المنتج').tap(),
  ]);
  expect(saveResponse.status).toBe(200);
  await expect(main.getByRole('status')).toContainText('تم حفظ المشهد في معرض المنتج');

  const persisted = await readGallery(browser, product.product.id);
  expect(persisted.images).toHaveLength(2);
  expect(persisted.images[0].id).toBe(product.gallery[0].id);
  expect(persisted.images[0].is_primary).toBe(true);
  expect(persisted.images[1].source).toBe('marketing_scene');
  expect(persisted.images[1].is_primary).toBe(false);
  expect(persisted.mirror).toBe(product.gallery[0].image_url);
});
