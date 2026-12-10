import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { MAX_GALLERY_IMAGE_BYTES as MAX_PHOTO_BYTES, MAX_GALLERY_IMAGES as MAX_IMAGES } from '../../shared/productGallery.mjs';
import { realSizePhoto } from '../../tests/support/realSizePhoto.mjs';

// #203: every product photo upload sends files at the largest size the server
// rule accepts (`images.*` max:5120, mirrored by MAX_GALLERY_IMAGE_BYTES),
// through the real backend. The direct-add request carries five of them
// (MAX_GALLERY_IMAGES), so it also needs post_max_size above PHP's default.
// Both fail when php/uploads.ini is not loaded.
const SOURCE = 'tests/fixtures/gallery-landscape.png';

async function openProducts({ app, browser, screen }) {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/?real-size-uploads=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/?real-size-uploads=ar');
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

/** Adds a card through the direct-add window and returns its product id. */
async function directAdd({ browser, screen, main }, productName: string, photos: string[]) {
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const intake = screen.getByRole('dialog', 'إضافة صنف جديد');
  const draft = intake.getByRole('region', 'صور المنتج');
  await draft.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles(photos);
  await expect(draft.getByRole('article')).toHaveCount(photos.length);
  await expect(draft.getByRole('alert')).toHaveCount(0);
  await intake.getByLabel('اسم الصنف').fill(productName);
  await intake.getByLabel('السعر المعتمد').fill('210');
  await intake.getByLabel('المادة والمواصفات').fill('نحاس دمشقي');
  await intake.getByLabel('الكمية').fill('2');
  await intake.getByLabel('الموقع').selectOption({ label: 'المستودع المركزي · مستودع' });
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/direct-add', { timeout: 60_000 }),
    intake.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  return (await response.json()).data.request.resolved_product.id as number;
}

async function galleryCount(browser, productId: number) {
  return browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images.length as number;
  }, productId);
}

async function openEditWindow({ screen, main }, productName: string) {
  const row = main.getByRole('row').filter({ hasText: productName });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'خيارات').tap();
  await screen.getByRole('menuitem', 'تعديل البطاقة').tap();
  return screen.getByRole('dialog', `تعديل البطاقة: ${productName}`).getByRole('region', 'إدارة صور المنتج');
}

test('an admin adds a card with five photos at the size limit and replaces one in the edit window', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const productName = `E2E Real Size ${Date.now()}`;
  const photos = Array.from({ length: MAX_IMAGES }, (_, index) => realSizePhoto(SOURCE, `admin-direct-add-${index + 1}.png`, MAX_PHOTO_BYTES));

  const productId = await directAdd({ browser, screen, main }, productName, photos);
  expect(await galleryCount(browser, productId)).toBe(MAX_IMAGES);

  // The «تعديل البطاقة» window uploads straight to the saved gallery: the path that failed in real use.
  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES, { timeout: 10_000 });
  await gallery.getByRole('button', 'حذف الصورة 5').tap();
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES - 1, { timeout: 10_000 });

  const replacement = realSizePhoto(SOURCE, 'admin-edit-window.png', MAX_PHOTO_BYTES);
  const [upload] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}/images`, { timeout: 60_000 }),
    gallery.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles(replacement),
  ]);
  expect(upload.status).toBe(201);
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES, { timeout: 10_000 });
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  expect(await galleryCount(browser, productId)).toBe(MAX_IMAGES);
});

test('the edit window explains a photo the server rejects and keeps the saved gallery', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const productName = `E2E Server Rejection ${Date.now()}`;
  const productId = await directAdd({ browser, screen, main }, productName, [realSizePhoto(SOURCE, 'admin-rejection-start.png', 64 * 1024)]);

  // A .png name and size pass the browser's checks; the bytes are not an image, so only the server refuses it.
  const notAnImage = realSizePhoto('package.json', 'admin-not-an-image.png', 64 * 1024);
  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  const [upload] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}/images`),
    gallery.getByRole('button', 'منطقة رفع صور المنتج: اسحب الصور أو انقر للاختيار').setInputFiles(notAnImage),
  ]);
  expect(upload.status).toBe(422);
  await expect(gallery.getByRole('alert')).toContainText('رفض الخادم الصورة "admin-not-an-image.png": الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.');
  await expect(gallery.getByRole('article')).toHaveCount(1);
  expect(await galleryCount(browser, productId)).toBe(1);
});

// #230: every message of the gallery routes reaches staff in their language, not as the server's English.
test('the edit window says in Arabic that the last photo stays when another window deleted the others', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const productName = `E2E Last Photo ${Date.now()}`;
  const photos = [1, 2].map((index) => realSizePhoto(SOURCE, `admin-last-photo-${index}.png`, 64 * 1024));
  const productId = await directAdd({ browser, screen, main }, productName, photos);
  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });

  // Another window deletes the second photo; this one still shows both, so the grid lets the first go.
  const otherWindow = await browser.evaluate(async (id: number) => {
    const token = decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const images = (await (await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data.images;
    const second = images.find((image: { is_primary: boolean }) => !image.is_primary);
    return (await fetch(`/api/admin/products/${id}/images/${second.id}`, { method: 'DELETE', headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } })).status;
  }, productId);
  expect(otherWindow).toBe(200);

  const [deletion] = await Promise.all([
    browser.waitForResponse(`**/api/admin/products/${productId}/images/*`),
    gallery.getByRole('button', 'حذف الصورة 1').tap(),
  ]);
  expect(deletion.status).toBe(422);
  expect((await deletion.json()).errors.image).toEqual(['A product must keep at least one image.']);
  await expect(gallery.getByRole('alert')).toContainText('لا يمكن حذف الصورة الوحيدة المتبقية: يجب أن يحتفظ كل منتج بصورة واحدة على الأقل.');
  await expect(gallery.getByRole('alert')).not.toContainText('A product must keep');
  // The window reloads the saved gallery: the one photo the server kept.
  await expect(gallery.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  expect(await galleryCount(browser, productId)).toBe(1);
});

// ADR 0027: whether the photos are really shown is in the pixels, not in the tree. CI has no
// model, so it runs with --exclude-tag live-model.
test('photos uploaded at the size limit show in the edit window', { session: 'admin', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = await openProducts({ app, browser, screen });
  const productName = `E2E Real Size Pixels ${Date.now()}`;
  const photos = [1, 2].map((index) => realSizePhoto(SOURCE, `admin-pixels-${index}.png`, MAX_PHOTO_BYTES));
  await directAdd({ browser, screen, main }, productName, photos);

  const gallery = await openEditWindow({ screen, main }, productName);
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await browser.evaluate(async () => {
    const images = [...document.querySelectorAll('[role="dialog"] article img')] as HTMLImageElement[];
    images[0]?.scrollIntoView({ block: 'center' });
    await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
  });
  await agent.assert(
    'Both product photo cards in the gallery show a pattern of dark navy diamonds on an orange and yellow background.',
    { vision: true, timeout: 120_000 },
  );
});
