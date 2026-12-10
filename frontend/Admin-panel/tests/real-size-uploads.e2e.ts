import { readFileSync } from 'node:fs';
import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { MAX_GALLERY_IMAGE_BYTES as MAX_PHOTO_BYTES, MAX_GALLERY_IMAGES as MAX_IMAGES } from '../../shared/productGallery.mjs';
import { laravelMaxBytes, realSizePhoto } from '../../tests/support/realSizePhoto.mjs';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';
import { signInStaff } from './support/staffSignIn';

// #203, #230: every staff photo upload sends files at the largest size the
// server rule accepts, through the real backend: product photos (`images.*`
// max:5120, mirrored by MAX_GALLERY_IMAGE_BYTES), support and internal message
// photos (`image` max:5120) and the scene page's source (`image` max:10240).
// The direct-add request carries five product photos (MAX_GALLERY_IMAGES), so
// it also needs post_max_size above PHP's default. Both fail when
// php/uploads.ini is not loaded.
const SOURCE = 'tests/fixtures/gallery-landscape.png';
const MESSAGE_PHOTO_BYTES = laravelMaxBytes(5120);
const SCENE_PHOTO_BYTES = laravelMaxBytes(10240);
// The theme the scene steps choose, by the names the scene service gives it.
const THEME = sceneTheme('old_damascus_wall');

/** The sizes of the photos a message response says the server stored. */
async function storedPhotoSizes(response) {
  return (await response.json()).data.message.attachments.map((photo: { size_bytes: number }) => photo.size_bytes);
}

async function openArabic({ app, browser }) {
  await browser.setViewport({ width: 1280, height: 900 });
  await app.open('/?real-size-uploads=initial');
  await browser.evaluate(() => {
    localStorage.setItem('damascene.auth.staff.language.v1', 'ar');
    localStorage.setItem('damascene.auth.staff.theme.v1', 'light');
  });
  await app.open('/?real-size-uploads=ar');
}

async function openProducts({ app, browser, screen }) {
  await openArabic({ app, browser });
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

/** Opens a «الرسائل» tab; a tab's name can carry an unread count, so it is matched by a pattern. */
async function openMessages({ app, browser, screen }, tab: RegExp) {
  await openArabic({ app, browser });
  await screen.getByRole('navigation').getByRole('button', /الرسائل/).tap();
  await screen.getByRole('tab', tab).tap();
  await expect(screen.getByRole('tab', tab)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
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

test('an admin sends a support reply with a photo at the size limit', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openMessages({ app, browser, screen }, /دعم الزبائن/);
  await screen.getByRole('button', 'محادثة دعم جديدة').tap();
  await expect(screen.getByLabel('اختر الزبون')).toBeVisible({ timeout: 10_000 });
  const customer = await browser.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="اختر الزبون"]');
    return Array.from(select?.options ?? []).find((option) => option.value !== '')?.value ?? '';
  });
  expect(customer).not.toBe('');
  await screen.getByLabel('اختر الزبون').selectOption({ value: customer });
  await screen.getByLabel('موضوع الدعم').fill(`E2E Real Size Support ${Date.now()}`);
  await screen.getByLabel('الرسالة الأولى للدعم').fill('صورة الطلب في الرد التالي.');
  const [started] = await Promise.all([
    browser.waitForResponse(/\/api\/staff\/support-conversations$/),
    screen.getByRole('button', 'بدء المحادثة').tap(),
  ]);
  expect(started.status).toBe(201);

  await screen.getByLabel('ملف صورة الدعم').setInputFiles(realSizePhoto(SOURCE, 'admin-support-reply.png', MESSAGE_PHOTO_BYTES));
  await screen.getByLabel('نص رد الدعم').fill('هذه صورة القطعة بالحجم الكامل.');
  const [reply] = await Promise.all([
    browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/messages$/, { timeout: 60_000 }),
    screen.getByRole('button', 'إرسال').tap(),
  ]);
  expect(reply.status).toBe(201);
  expect(await storedPhotoSizes(reply)).toEqual([MESSAGE_PHOTO_BYTES]);
  await expect(screen.getByRole('button', /فتح معاينة الصورة/).first()).toBeVisible({ timeout: 10_000 });
});

test('an admin sends an internal message with a photo at the size limit', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openMessages({ app, browser, screen }, /المحادثات الداخلية/);
  await screen.getByRole('button', 'محادثة جديدة').tap();
  await expect(screen.getByText('اختر مديراً نشطاً')).toBeVisible({ timeout: 10_000 });
  await screen.getByRole('button', /مدير فرع/).first().tap();
  await expect(screen.getByText('سجل خاص ثابت')).toBeVisible({ timeout: 10_000 });

  const text = `E2E Real Size Internal ${Date.now()}`;
  await screen.getByLabel('ملف الصورة المرفقة').setInputFiles(realSizePhoto(SOURCE, 'admin-internal-message.png', MESSAGE_PHOTO_BYTES));
  await screen.getByLabel('نص الرسالة').fill(text);
  const [sent] = await Promise.all([
    browser.waitForResponse(/\/api\/staff\/internal-conversations\/\d+\/messages$/, { timeout: 60_000 }),
    screen.getByRole('button', 'إرسال').tap(),
  ]);
  expect(sent.status).toBe(201);
  expect(await storedPhotoSizes(sent)).toEqual([MESSAGE_PHOTO_BYTES]);
  await expect(screen.getByText(text).first()).toBeVisible({ timeout: 10_000 });
});

test('an admin generates a marketing scene from a photo at the size limit', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openArabic({ app, browser });
  const main = screen.getByRole('main');
  await screen.getByRole('navigation').getByRole('button', 'توليد المشهد التسويقي').tap();
  await expect(main.getByRole('heading', 'مولّد المشهد التسويقي', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('ابحث عن منتج').fill('Copper Tray');
  await main.getByRole('option', /Copper Tray/).tap();
  await main.getByRole('button', 'منطقة رفع الصورة').setInputFiles(realSizePhoto(SOURCE, 'admin-scene-source.png', SCENE_PHOTO_BYTES));
  await expect(main.getByText('سيُنشأ المشهد من الصورة المرفوعة.')).toBeVisible();
  await main.getByRole('button', `اختيار النمط: ${THEME.name_ar}`).tap();

  // Through the backend and the scene-service stand-in, no browser stub.
  const [generated] = await Promise.all([
    browser.waitForResponse('**/api/staff/scene/marketing', { timeout: 60_000 }),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generated.status).toBe(200);
  await expect(main.getByRole('img', 'المشهد التسويقي المُولَّد')).toBeVisible({ timeout: 15_000 });
});

test('an admin adds a photo at the size limit to a branch gallery proposal and approves it', { session: 'admin' }, async ({ app, browser, screen }) => {
  const main = await openProducts({ app, browser, screen });
  const productName = `E2E Real Size Review ${Date.now()}`;
  const productId = await directAdd({ browser, screen, main }, productName, [realSizePhoto(SOURCE, 'admin-review-start.png', 64 * 1024)]);

  // The branch asks to add a small photo to the card (set up through its API; the branch window is the store-manager suite's).
  await app.open('/api/staff/me');
  await signInStaff(browser, credentials.user('manager'));
  const smallPng = readFileSync('tests/fixtures/product-request.png').toString('base64');
  const requestNumber = await browser.evaluate(async ([id, png]: [number, string]) => {
    const token = decodeURIComponent(document.cookie.split('; ').find((part) => part.startsWith('XSRF-STAFF='))?.slice('XSRF-STAFF='.length) ?? '');
    const snapshot = (await (await fetch(`/api/store-manager/products/${id}/images`, { headers: { Accept: 'application/json' } })).json()).data;
    const entries = snapshot.images.map((image: { id: number; is_primary: boolean }) => ({ product_image_id: image.id, is_primary: image.is_primary, removed: false }));
    entries.push({ new_image_index: 0, is_primary: false, removed: false });
    const body = new FormData();
    body.append('type', 'modification');
    body.append('product_id', String(id));
    body.append('gallery', JSON.stringify({ base_fingerprint: snapshot.fingerprint, revision: 0, entries }));
    body.append('images[]', new Blob([Uint8Array.from(atob(png), (char) => char.charCodeAt(0))], { type: 'image/png' }), 'branch.png');
    const response = await fetch('/api/store-manager/product-requests', { method: 'POST', body, headers: { Accept: 'application/json', 'X-XSRF-TOKEN': token } });
    return (await response.json()).data.request.number as string;
  }, [productId, smallPng]);
  await signInStaff(browser, credentials.user('admin'));

  await app.open('/?real-size-uploads=review');
  await screen.getByRole('navigation').getByRole('button', 'إدارة المنتجات').tap();
  await main.getByRole('tab', 'مراجعة الطلبات', { exact: true }).tap();
  const card = main.getByRole('article').filter({ hasText: requestNumber });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.getByRole('button', /مراجعة الطلب/).tap();
  const dialog = screen.getByRole('dialog', /مراجعة الطلب/);
  const gallery = dialog.getByRole('region', 'الصور المقترحة (قابلة للتعديل قبل الاعتماد)');
  await expect(gallery.getByRole('article')).toHaveCount(2, { timeout: 10_000 });
  await gallery.getByLabel('اختيار صور المعرض').setInputFiles(realSizePhoto(SOURCE, 'admin-review-added.png', MAX_PHOTO_BYTES));
  await expect(gallery.getByRole('article')).toHaveCount(3);
  await expect(gallery.getByRole('alert')).toHaveCount(0);

  const [review] = await Promise.all([
    browser.waitForResponse('**/api/admin/product-requests/*/review', { timeout: 60_000 }),
    dialog.getByRole('button', 'قبول', { exact: true }).tap(),
  ]);
  expect(review.status).toBe(200);
  await expect.poll(() => galleryCount(browser, productId), { timeout: 10_000 }).toBe(3);
});
