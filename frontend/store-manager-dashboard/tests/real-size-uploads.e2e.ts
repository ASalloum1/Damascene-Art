import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { MAX_GALLERY_IMAGE_BYTES as MAX_PHOTO_BYTES, MAX_GALLERY_IMAGES as MAX_IMAGES } from '../../shared/productGallery.mjs';
import { realSizePhoto } from '../../tests/support/realSizePhoto.mjs';

// #203: the branch request and the online manager's gallery upload photos at
// the largest size the server rule accepts (`images.*` max:5120, mirrored by
// MAX_GALLERY_IMAGE_BYTES), through the real backend. Five of them
// (MAX_GALLERY_IMAGES) in one request also need post_max_size above PHP's
// default. Both fail when php/uploads.ini is not loaded.
const SOURCE = 'tests/fixtures/product-request.png';

const maxSizePhotos = (prefix: string) => Array.from(
  { length: MAX_IMAGES },
  (_, index) => realSizePhoto(SOURCE, `${prefix}-${index + 1}.png`, MAX_PHOTO_BYTES),
);

async function openProducts({ app, browser, screen }) {
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/store/?real-size-uploads=ar');
  await screen.getByRole('navigation', 'القائمة الرئيسية').getByRole('button', 'إدارة المنتجات').tap();
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

/** Fills the add window with five photos at the size limit and returns it. */
async function fillAddWindow({ screen, main }, product: string, prefix: string) {
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const dialog = screen.getByRole('dialog', 'إضافة صنف جديد');
  const gallery = dialog.getByRole('region', 'صور المنتج');
  await gallery.getByLabel('اختيار صور المعرض').setInputFiles(maxSizePhotos(prefix));
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES);
  await expect(gallery.getByText(`${MAX_IMAGES} / 5`, { exact: true })).toBeVisible();
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  await dialog.getByLabel('اسم الصنف').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('نحاس مطروق');
  await dialog.getByLabel('السعر المقترح').fill('180');
  await dialog.getByLabel('الكمية الواردة').fill('2');
  return dialog;
}

test('a branch sends an add request with five photos at the size limit', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const product = `E2E Real Size Branch ${Date.now()}`;
  const dialog = await fillAddWindow({ screen, main }, product, 'branch-request');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests', { timeout: 60_000 }),
    dialog.getByRole('button', 'إرسال طلب الإضافة').tap(),
  ]);
  expect(response.status).toBe(201);
  const request = main.getByRole('article').filter({ has: screen.getByRole('heading', product, { exact: true }) });
  await expect(request.getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
});

test('an online manager adds a card with five photos at the size limit and replaces one in the edit window', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const product = `E2E Real Size Online ${Date.now()}`;
  const dialog = await fillAddWindow({ screen, main }, product, 'online-direct-add');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/direct-add', { timeout: 60_000 }),
    dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  const productId = (await response.json()).data.request.resolved_product.id as number;

  // The «تعديل البطاقة» window uploads straight to the saved gallery.
  await main.getByLabel('بحث عن منتج أو رمز QR...').fill(product);
  const row = main.getByRole('row').filter({ hasText: product });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'خيارات').tap();
  await row.getByRole('menuitem', 'تعديل البطاقة').tap();
  const gallery = screen.getByRole('dialog').getByRole('region', 'إدارة صور المنتج');
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES, { timeout: 10_000 });
  await gallery.getByRole('button', 'حذف الصورة 5').tap();
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES - 1, { timeout: 10_000 });

  const [upload] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/products/${productId}/images`, { timeout: 60_000 }),
    gallery.getByLabel('اختيار صور المعرض').setInputFiles(realSizePhoto(SOURCE, 'online-edit-window.png', MAX_PHOTO_BYTES)),
  ]);
  expect(upload.status).toBe(201);
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES, { timeout: 10_000 });
  await expect(gallery.getByRole('alert')).toHaveCount(0);
});
