import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { toast } from './support/toast.ts';
import { chooseCustomOrder, fillOtherLineAndContinue, next } from './support/customOrderForm.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #203, #230: customer photos at the largest size the server rule accepts,
// through the real backend: max:10240 for the custom-order photo and the scene
// editor's image, max:5120 for a support request («تواصل معنا») and a support
// reply. Above PHP's 2 MB default, so these fail when php/uploads.ini is not
// loaded. Visual search covers its own 10 MB photo in visual-search.e2e.ts.
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);
const SUPPORT_PHOTO_BYTES = laravelMaxBytes(5120);

/** The sizes of the photos a message response says the server stored. */
async function storedPhotoSizes(response) {
  return (await response.json()).data.message.attachments.map((photo: { size_bytes: number }) => photo.size_bytes);
}

async function openCustomOrder({ app, screen }) {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'طلب مخصص').tap();
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible({ timeout: 10_000 });
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(screen, main, 'صندوق مجوهرات مطعّم بالصدف');
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  return main;
}

/** Attaches the photo on «الميزانية والصورة», sends from the review and returns the server's status. */
async function sendCustomOrder({ browser, main }, photo: string) {
  await main.getByLabel('صورة مرجعية').setInputFiles(photo);
  await expect(main.getByText(`تم اختيار: ${photo.split('/').pop()}`)).toBeVisible();
  await next(main, 'مراجعة وإرسال');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  return response.status;
}

/** A .png name and size pass the page's checks; the bytes are not an image, so only the server refuses it. */
async function sendRejectedCustomOrder({ app, browser, screen }) {
  const main = await openCustomOrder({ app, screen });
  const notAnImage = realSizePhoto('package.json', 'custom-order-not-an-image.png', 64 * 1024);
  expect(await sendCustomOrder({ browser, main }, notAnImage)).toBe(422);
  return main;
}

const PHOTO_ERROR = 'لم تُقبل الصورة المرجعية: يجب أن تكون بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز 10 ميغابايت';

// The custom order with a photo at the size limit is in custom-order.e2e.ts (#258).

// ADR 0034 (owner, 13 Dec 2026): the refusal is a Toast that only informs; the review step keeps no
// alert box, and «تعديل» beside «الميزانية والصورة» is the way to change the photo.
test('a custom order explains a reference photo the server rejects', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = await sendRejectedCustomOrder({ app, browser, screen });
  await expect(toast(screen, PHOTO_ERROR)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert')).toHaveCount(0);
  await expect(main.getByText(PHOTO_ERROR)).toHaveCount(0);
  await expect(main.getByRole('heading', 'أُرسل طلبك المخصص')).toHaveCount(0);
});

// ADR 0027: a judgment a locator cannot state. CI has no model, so it runs with --exclude-tag live-model.
test('a custom order rejection tells the customer what to fix', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = await sendRejectedCustomOrder({ app, browser, screen });
  await expect(toast(screen, PHOTO_ERROR)).toBeVisible({ timeout: 10_000 });
  await agent.assert('The custom order form tells the customer that their reference photo was not accepted.', { timeout: 120_000 });
});

test('a customer generates a scene from a photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'محرّر المشهد').tap();
  await expect(main.getByRole('heading', 'محرّر المشهد')).toBeVisible();

  await main.getByRole('button', /اسحب صورة هنا أو انقر للاختيار/).setInputFiles(realSizePhoto(SOURCE, 'scene-editor-max.png', MAX_PHOTO_BYTES));
  await main.getByLabel('وصف المشهد').fill('ضع القطعة على طاولة رخامية');
  const [generated] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/, { timeout: 60_000 }),
    main.getByRole('button', 'توليد المشهد').tap(),
  ]);
  expect(generated.status).toBe(200);
  await expect(main.getByRole('img', 'المشهد المُولَّد')).toBeVisible({ timeout: 10_000 });
});

// Another seeded customer than the `customer` session: customer-support.e2e.ts needs that inbox empty.
test('a customer sends a support request and a reply, each with a photo at the size limit', async ({ app, browser, screen }) => {
  const customer = credentials.user('supportUploads');
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await header.getByRole('button', 'الدخول قائمة الحساب').tap();
  await header.getByRole('button', 'تسجيل الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await app.open('/contact');
  const subject = `E2E Real Size Support ${Date.now()}`;
  await main.getByLabel('الموضوع').fill(subject);
  await main.getByLabel('الرسالة').fill('صورة القطعة المتضررة مرفقة.');
  // One byte over the limit: the form names the error and ties it to the photo control.
  await main.getByLabel('ملف الصورة').setInputFiles(realSizePhoto(SOURCE, 'contact-us-over.png', SUPPORT_PHOTO_BYTES + 1));
  const photoError = main.getByText('الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.');
  await expect(photoError).toBeVisible();
  const photoButton = main.getByRole('button', 'إرفاق صورة');
  await expect(photoButton).toHaveAttribute('aria-invalid', 'true');
  await expect(photoButton).toHaveAttribute('aria-describedby', 'contact-new-photo-error');
  await expect(photoError).toHaveAttribute('id', 'contact-new-photo-error');
  await main.getByLabel('ملف الصورة').setInputFiles(realSizePhoto(SOURCE, 'contact-us-max.png', SUPPORT_PHOTO_BYTES));
  const [request] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/contact-us$/, { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الرسالة').tap(),
  ]);
  expect(request.status).toBe(201);
  expect(await storedPhotoSizes(request)).toEqual([SUPPORT_PHOTO_BYTES]);
  await expect(main.getByText('صورة القطعة المتضررة مرفقة.').first()).toBeVisible({ timeout: 10_000 });

  await main.getByLabel('ملف الصورة').setInputFiles(realSizePhoto(SOURCE, 'support-reply-max.png', SUPPORT_PHOTO_BYTES));
  await main.getByLabel('ردّك', { exact: true }).fill('وهذه صورة ثانية من زاوية أخرى.');
  const [reply] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/support-conversations\/\d+\/messages$/, { timeout: 60_000 }),
    main.getByRole('button', 'إرسال', { exact: true }).tap(),
  ]);
  expect(reply.status).toBe(201);
  expect(await storedPhotoSizes(reply)).toEqual([SUPPORT_PHOTO_BYTES]);
  await expect(main.getByText('وهذه صورة ثانية من زاوية أخرى.').first()).toBeVisible({ timeout: 10_000 });
});
