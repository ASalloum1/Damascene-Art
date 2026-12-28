import { afterEach, test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import type { App, Screen } from 'e2e';
import { expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { signInAs } from './support/account.ts';
import { budgetField, chooseCustomOrder, fillOtherLineAndContinue, next } from './support/customOrderForm.ts';
import { accountButton, goTo } from './support/header.ts';
import { addPlacePhoto, chooseProduct, madePicture, makeButton, whereField } from './support/scene.ts';
import { toasts, trouble } from './support/toast.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #203, #230: customer photos at the largest size the server rule accepts, through the real backend: max:10240 for the
// photo of a custom order and of a room, max:5120 for a message to the store and a reply. Above PHP's 2 MB default, so
// these fail when php/uploads.ini is not loaded. Visual search covers its own 10 MB photo in visual-search.e2e.ts.
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);
const SUPPORT_PHOTO_BYTES = laravelMaxBytes(5120);

/** The sizes of the photos a message response says the server stored. */
async function storedPhotoSizes(response) {
  return (await response.json()).data.message.attachments.map((photo: { size_bytes: number }) => photo.size_bytes);
}

/** A .png name and size pass the page's checks; the bytes are not an image, so only the server refuses it. */
async function sendRejectedCustomOrder(app: App, browser: Browser, screen: Screen) {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(main, 'صندوق مجوهرات مطعّم بالصدف');
  await budgetField(main).fill('500');
  await main.getByLabel('أضف صورة').setInputFiles(realSizePhoto('package.json', 'custom-order-not-an-image.png', 64 * 1024));
  await expect(main.getByText('custom-order-not-an-image.png')).toBeVisible();
  await next(main, 'مراجعة وإرسال');
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(422);
}

const PHOTO_ERROR = 'لم تُقبل الصورة المرجعية: يجب أن تكون بصيغة JPG أو PNG أو WEBP وبحجم لا يتجاوز 10 ميغابايت';

// The custom order with a photo at the size limit is in custom-order.e2e.ts (#258).

// ADR 0066: the refusal stands beside the button that was pressed, and «تعديل» beside the photo is the way to change it.
test('a custom order explains a reference photo the server rejects', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await sendRejectedCustomOrder(app, browser, screen);
  await expect(trouble(screen, PHOTO_ERROR)).toBeVisible({ timeout: 10_000 });
  await expect(toasts(screen)).toHaveCount(0);
  await expect(main.getByRole('heading', 'وصلنا طلبك')).toHaveCount(0);
  await main.getByRole('button', 'تعديل: صورة مرجعية').tap();
  await expect(main.getByText('custom-order-not-an-image.png')).toBeVisible();
  await expect(main.getByRole('button', 'إزالة الصورة')).toBeVisible();
});

// ADR 0027: a judgment a locator cannot state. CI has no model, so it runs with --exclude-tag live-model.
test('a custom order rejection tells the customer what to fix', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  await sendRejectedCustomOrder(app, browser, screen);
  await expect(trouble(screen, PHOTO_ERROR)).toBeVisible({ timeout: 10_000 });
  await agent.assert(
    'On the last step of a custom order in Arabic, a tinted box above the filled button إرسال الطلب says that the reference photo was not accepted, and which kinds of photos are. Nothing covers the words in the box. Their letters are dark, neither pale nor faint.',
    { vision: 'only', timeout: 120_000 },
  );
});

test('a customer sees a product in a photo of their room at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  await goTo(screen, 'المنتج في غرفتك');
  await expect(whereField(screen)).toBeVisible({ timeout: 10_000 });
  await chooseProduct(screen);
  await addPlacePhoto(screen, realSizePhoto(SOURCE, 'scene-editor-max.png', MAX_PHOTO_BYTES));
  await whereField(screen).fill('على طاولة رخامية');
  const [generated] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/scene\/customer-edit$/, { timeout: 60_000 }),
    makeButton(screen).tap(),
  ]);
  expect(generated.status).toBe(200);
  await expect(madePicture(screen, 'على طاولة رخامية')).toBeVisible({ timeout: 10_000 });
});

// Another seeded customer than the `customer` session: customer-support.e2e.ts needs that inbox empty.
test('a customer sends a message and a reply, each with a photo at the size limit', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/contact');
  await main.getByRole('link', 'تسجيل الدخول').tap();
  await signInAs(screen, 'supportUploads');
  await expect(browser).toHaveURL('/contact');
  await main.getByLabel('الموضوع').fill(`E2E Real Size Support ${Date.now()}`, { timeout: 15_000 });
  await main.getByLabel('الرسالة').fill('صورة المنتج المتضرر مرفقة.');
  // One byte over the limit: the form names the error and ties it to the photo control.
  await main.getByLabel('ملف الصورة').setInputFiles(realSizePhoto(SOURCE, 'contact-us-over.png', SUPPORT_PHOTO_BYTES + 1));
  const photoError = main.getByText('الصورة أكبر من 5 ميغابايت. اختر صورة أصغر.');
  await expect(photoError).toBeVisible();
  await expect(main.getByRole('button', 'إرفاق صورة')).toHaveAttribute('aria-describedby', (await photoError.getAttribute('id'))!);
  await main.getByLabel('ملف الصورة').setInputFiles(realSizePhoto(SOURCE, 'contact-us-max.png', SUPPORT_PHOTO_BYTES));
  await expect(photoError).toHaveCount(0);
  const [request] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/contact-us$/, { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الرسالة').tap(),
  ]);
  expect(request.status).toBe(201);
  expect(await storedPhotoSizes(request)).toEqual([SUPPORT_PHOTO_BYTES]);
  // The conversation has taken the place of the form, which had a photo control of its own.
  await expect(main.getByRole('log').getByText('صورة المنتج المتضرر مرفقة.')).toBeVisible({ timeout: 10_000 });

  await main.getByLabel('ملف الصورة').setInputFiles(realSizePhoto(SOURCE, 'support-reply-max.png', SUPPORT_PHOTO_BYTES));
  await expect(main.getByText('support-reply-max.png')).toBeVisible();
  await main.getByLabel('ردّك', { exact: true }).fill('وهذه صورة ثانية من زاوية أخرى.');
  const [reply] = await Promise.all([
    browser.waitForResponse(/\/api\/customers\/support-conversations\/\d+\/messages$/, { timeout: 60_000 }),
    main.getByRole('button', 'إرسال', { exact: true }).tap(),
  ]);
  expect(reply.status).toBe(201);
  expect(await storedPhotoSizes(reply)).toEqual([SUPPORT_PHOTO_BYTES]);
  await expect(main.getByText('وهذه صورة ثانية من زاوية أخرى.').first()).toBeVisible({ timeout: 10_000 });
});
