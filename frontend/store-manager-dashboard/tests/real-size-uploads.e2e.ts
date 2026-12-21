import { openFromRail } from './support/staffShell.ts';
import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { MAX_GALLERY_IMAGE_BYTES as MAX_PHOTO_BYTES, MAX_GALLERY_IMAGES as MAX_IMAGES } from '../../shared/productGallery.mjs';
import { realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { signInStaff } from './support/staffSignIn';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #203, #230: the branch requests (a new card, a gallery edit) and the online
// manager's gallery and review upload photos at the largest size the server
// rule accepts (`images.*` max:5120, mirrored by MAX_GALLERY_IMAGE_BYTES),
// through the real backend. Five of them (MAX_GALLERY_IMAGES) in one request
// also need post_max_size above PHP's default. Both fail when
// php/uploads.ini is not loaded.
const SOURCE = 'tests/fixtures/product-request.png';

const maxSizePhotos = (prefix: string) => Array.from(
  { length: MAX_IMAGES },
  (_, index) => realSizePhoto(SOURCE, `${prefix}-${index + 1}.png`, MAX_PHOTO_BYTES),
);

/**
 * Signs this browser in as another staff member and opens «إدارة المنتجات». It drops this
 * context's cookies instead of signing out, so the saved sessions other tests reuse stay valid.
 */
async function openProductsAs({ app, browser, screen }, account: 'manager' | 'online') {
  await browser.clearCookies();
  await signInStaff({ app, browser, screen }, credentials.user(account));
  await openFromRail(screen, 'إدارة المنتجات');
  await expect(screen.getByRole('main').getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
}

async function galleryCount(browser, productId: number) {
  return browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/online-manager/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images.length as number;
  }, productId);
}

async function openProducts({ app, browser, screen }) {
  await browser.setViewport({ width: 1280, height: 800 });
  await app.open('/store/');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/store/?real-size-uploads=ar');
  await openFromRail(screen, 'إدارة المنتجات');
  const main = screen.getByRole('main');
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

/** Fills the add window with `photos` and returns it. */
async function fillAddWindow({ screen, main }, product: string, photos: string[], online = false) {
  await main.getByRole('button', 'إضافة منتج', { exact: true }).tap();
  const dialog = screen.getByRole('dialog', 'إضافة صنف جديد');
  const gallery = dialog.getByRole('region', 'صور المنتج');
  await gallery.getByLabel('اختيار صور المعرض').setInputFiles(photos);
  await expect(gallery.getByRole('article')).toHaveCount(photos.length);
  await expect(gallery.getByText(`${photos.length} / 5`, { exact: true })).toBeVisible();
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  if (online) await dialog.getByRole('tab', 'المعلومات').tap();
  await dialog.getByLabel('اسم الصنف').fill(product);
  await dialog.getByLabel('المادة والمواصفات').fill('نحاس مطروق');
  await dialog.getByLabel('السعر المقترح').fill('180');
  await dialog.getByLabel(online ? 'الكمية المتاحة' : 'الكمية الواردة').fill('2');
  return dialog;
}

test('a branch sends an add request with five photos at the size limit', { session: 'store-manager' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const product = `E2E Real Size Branch ${Date.now()}`;
  const dialog = await fillAddWindow({ screen, main }, product, maxSizePhotos('branch-request'));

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
  const dialog = await fillAddWindow({ screen, main }, product, maxSizePhotos('online-direct-add'), true);

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/direct-add', { timeout: 60_000 }),
    dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(response.status).toBe(201);
  const productId = (await response.json()).data.request.resolved_product.id as number;

  // The «تعديل المنتج وصوره» window uploads straight to the saved gallery.
  await main.getByLabel('بحث عن منتج أو رمز QR...').fill(product);
  const row = main.getByRole('row').filter({ hasText: product });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'خيارات').tap();
  await row.getByRole('menuitem', 'تعديل المنتج وصوره').tap();
  const gallery = screen.getByRole('dialog').getByRole('region', 'إدارة صور المنتج');
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES, { timeout: 10_000 });
  await gallery.getByRole('button', 'حذف الصورة 5').tap();
  await screen.getByRole('group', 'تأكيد حذف الصورة 5').getByRole('button', 'حذف').tap();
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES - 1, { timeout: 10_000 });

  const [upload] = await Promise.all([
    browser.waitForResponse(`**/api/online-manager/products/${productId}/images`, { timeout: 60_000 }),
    gallery.getByLabel('اختيار صور المعرض').setInputFiles(realSizePhoto(SOURCE, 'online-edit-window.png', MAX_PHOTO_BYTES)),
  ]);
  expect(upload.status).toBe(201);
  await expect(gallery.getByRole('article')).toHaveCount(MAX_IMAGES, { timeout: 10_000 });
  await expect(gallery.getByRole('alert')).toHaveCount(0);
});

test('a branch proposes a gallery photo at the size limit and the online manager adds another before approving', { session: 'online-manager' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const product = `E2E Real Size Proposal ${Date.now()}`;
  const dialog = await fillAddWindow({ screen, main }, product, [realSizePhoto(SOURCE, 'proposal-start.png', 64 * 1024)]);
  const [added] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/direct-add', { timeout: 60_000 }),
    dialog.getByRole('button', 'إضافة واعتماد مباشرة').tap(),
  ]);
  expect(added.status).toBe(201);
  const productId = (await added.json()).data.request.resolved_product.id as number;

  // The branch's «طلب تعديل» window proposes one more photo for the saved card.
  await openProductsAs({ app, browser, screen }, 'manager');
  await main.getByLabel('بحث عن منتج أو رمز QR...').fill(product);
  const row = main.getByRole('row').filter({ hasText: product });
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.getByRole('button', 'خيارات').tap();
  await row.getByRole('menuitem', 'طلب تعديل').tap();
  const editDialog = screen.getByRole('dialog', `طلب تعديل: ${product}`);
  const branchGallery = editDialog.getByRole('region', 'صور المنتج المقترحة');
  await expect(branchGallery.getByRole('article')).toHaveCount(1, { timeout: 10_000 });
  await branchGallery.getByLabel('اختيار صور المعرض').setInputFiles(realSizePhoto(SOURCE, 'branch-proposal.png', MAX_PHOTO_BYTES));
  await expect(branchGallery.getByRole('article')).toHaveCount(2);
  await expect(branchGallery.getByRole('alert')).toHaveCount(0);
  const [submitted] = await Promise.all([
    browser.waitForResponse('**/api/store-manager/product-requests', { timeout: 60_000 }),
    editDialog.getByRole('button', 'إرسال طلب التعديل').tap(),
  ]);
  expect(submitted.status).toBe(201);
  const requestNumber = (await submitted.json()).data.request.number as string;

  // The online manager adds another photo at the size limit in the review window, then approves.
  await openProductsAs({ app, browser, screen }, 'online');
  await screen.getByRole('tab', 'مراجعة الطلبات').tap();
  const card = main.getByRole('article').filter({ hasText: requestNumber });
  await expect(card.getByText('بانتظار المراجعة')).toBeVisible({ timeout: 10_000 });
  await card.getByRole('button', /مراجعة الطلب/).tap();
  const reviewDialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const reviewGallery = reviewDialog.getByRole('region', 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)');
  await expect(reviewGallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await reviewGallery.getByLabel('اختيار صور المعرض').setInputFiles(realSizePhoto(SOURCE, 'online-review.png', MAX_PHOTO_BYTES));
  await expect(reviewGallery.getByRole('article')).toHaveCount(3);
  await expect(reviewGallery.getByRole('alert')).toHaveCount(0);
  const [review] = await Promise.all([
    browser.waitForResponse('**/api/online-manager/product-requests/*/review', { timeout: 60_000 }),
    reviewDialog.getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(review.status).toBe(200);
  await expect.poll(() => galleryCount(browser, productId), { timeout: 10_000 }).toBe(3);
});
