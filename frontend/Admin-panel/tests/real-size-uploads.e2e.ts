import { openFromRail } from './support/navigation.ts';
import { readFileSync } from 'node:fs';
import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { MAX_GALLERY_IMAGE_BYTES as MAX_PHOTO_BYTES, MAX_GALLERY_IMAGES as MAX_IMAGES } from '../../shared/productGallery.mjs';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { sceneTheme } from '../../tests/support/sceneTheme.mjs';
import { directAdd, openEditWindow } from './support/productWindows';
import { signInStaff, staffXsrfToken } from './support/staffSignIn';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #203, #230: every staff photo upload sends files at the largest size the
// server rule accepts, through the real backend: product photos (`images.*`
// max:5120, mirrored by MAX_GALLERY_IMAGE_BYTES), support and internal message
// photos (`image` max:5120, also the photo that starts a support conversation)
// and the scene page's source (`image` max:10240).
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
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
  await expect(main.getByRole('heading', 'إدارة المنتجات', { level: 1 })).toBeVisible({ timeout: 10_000 });
  return main;
}

/** Opens a «الرسائل» tab; a tab's name can carry an unread count, so it is matched by a pattern. */
async function openMessages({ app, browser, screen }, tab: RegExp) {
  await openArabic({ app, browser });
  await openFromRail(screen, /الرسائل/);
  await screen.getByRole('tab', tab).tap();
  await expect(screen.getByRole('tab', tab)).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 });
}

async function galleryCount(browser, productId: number) {
  return browser.evaluate(async (id: number) => {
    const response = await fetch(`/api/admin/products/${id}/images`, { headers: { Accept: 'application/json' } });
    return (await response.json()).data.images.length as number;
  }, productId);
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
  await gallery.getByRole('group', 'تأكيد حذف الصورة 5').getByRole('button', 'حذف').tap();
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
  // A refused upload is an operation error: the app's toast says it (#243, ADR 0034).
  await expect(screen.getByRole('region', 'الإشعارات').getByRole('alert').filter({ hasText: 'رفض الخادم الصورة "admin-not-an-image.png": الصيغ المسموحة هي JPEG وPNG وWebP بحجم لا يتجاوز 5 MB.' })).toBeVisible();
  await expect(gallery.getByRole('alert')).toHaveCount(0);
  await expect(gallery.getByRole('article')).toHaveCount(1);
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

// #230: the «محادثة دعم جديدة» dialog starts a conversation with a photo alone, at the
// size limit. Its own check refuses a photo one kilobyte over and keeps the chosen one.
test('an admin starts a support conversation with a photo alone, then replies with one, at the size limit', { session: 'admin' }, async ({ app, browser, screen }) => {
  await openMessages({ app, browser, screen }, /دعم الزبائن/);
  await screen.getByRole('button', 'محادثة دعم جديدة').tap();
  const startDialog = screen.getByRole('dialog', 'محادثة دعم جديدة');
  await expect(startDialog.getByLabel('اختر الزبون')).toBeVisible({ timeout: 10_000 });
  // The dialog opens before its customer list arrives, so wait for the first customer.
  const firstCustomer = () => browser.evaluate(() => {
    const select = document.querySelector<HTMLSelectElement>('select[aria-label="اختر الزبون"]');
    return Array.from(select?.options ?? []).find((option) => option.value !== '')?.value ?? '';
  });
  await expect.poll(firstCustomer, { timeout: 10_000 }).not.toBe('');
  const customer = await firstCustomer();
  await startDialog.getByLabel('اختر الزبون').selectOption({ value: customer });
  await startDialog.getByLabel('موضوع الدعم').fill(`E2E Real Size Support ${Date.now()}`);

  const photoInput = startDialog.getByLabel('صورة الرسالة الأولى');
  await photoInput.setInputFiles(realSizePhoto(SOURCE, 'admin-support-start.png', MESSAGE_PHOTO_BYTES));
  await expect(startDialog.getByText('admin-support-start.png')).toBeVisible({ timeout: 10_000 });
  await expect(startDialog.getByText('5 ميغابايت من 5 ميغابايت')).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.querySelector<HTMLImageElement>('dialog[open] img')?.naturalWidth ?? 0)).toBeGreaterThan(0);

  await photoInput.setInputFiles(realSizePhoto(SOURCE, 'admin-support-too-large.png', MESSAGE_PHOTO_BYTES + 1024));
  await expect(startDialog.getByRole('alert')).toHaveText('حجم هذه الصورة 5.1 ميغابايت، والحد 5 ميغابايت. اختر صورة أصغر.');
  await expect(startDialog.getByText('admin-support-start.png')).toBeVisible();

  // With a photo attached the first message is optional, so the photo alone starts the conversation.
  await expect(startDialog.getByLabel('الرسالة الأولى للدعم')).toHaveAttribute('placeholder', 'أضف تعليقاً على الصورة (اختياري)...');
  const [started] = await Promise.all([
    browser.waitForResponse(/\/api\/staff\/support-conversations$/, { timeout: 60_000 }),
    startDialog.getByRole('button', 'بدء المحادثة').tap(),
  ]);
  expect(started.status).toBe(201);
  const startedMessage = (await started.json()).data.message;
  expect(startedMessage.body).toBeNull();
  expect(startedMessage.attachments.map((photo: { size_bytes: number }) => photo.size_bytes)).toEqual([MESSAGE_PHOTO_BYTES]);
  await expect(startDialog).toBeHidden();
  await expect(screen.getByRole('button', 'فتح معاينة الصورة: admin-support-start.png')).toBeVisible({ timeout: 10_000 });

  await screen.getByLabel('ملف صورة الدعم').setInputFiles(realSizePhoto(SOURCE, 'admin-support-reply.png', MESSAGE_PHOTO_BYTES));
  await screen.getByLabel('نص رد الدعم').fill('هذه صورة القطعة بالحجم الكامل.');
  const [reply] = await Promise.all([
    browser.waitForResponse(/\/api\/staff\/support-conversations\/\d+\/messages$/, { timeout: 60_000 }),
    screen.getByRole('button', 'إرسال').tap(),
  ]);
  expect(reply.status).toBe(201);
  expect(await storedPhotoSizes(reply)).toEqual([MESSAGE_PHOTO_BYTES]);
  await expect(screen.getByRole('button', 'فتح معاينة الصورة: admin-support-reply.png')).toBeVisible({ timeout: 10_000 });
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
  await screen.getByRole('navigation').getByRole('link', 'توليد المشهد التسويقي').tap();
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
  const requestNumber = await browser.evaluate(async ([id, png, token]: [number, string, string]) => {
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
  }, [productId, smallPng, await staffXsrfToken(browser)]);
  await signInStaff(browser, credentials.user('admin'));

  await app.open('/?real-size-uploads=review');
  await screen.getByRole('navigation').getByRole('link', 'إدارة المنتجات').tap();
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
