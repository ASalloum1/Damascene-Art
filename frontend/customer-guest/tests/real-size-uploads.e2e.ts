import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto } from '../../tests/support/realSizePhoto.mjs';

// #203: customer photos at the largest size the server rule accepts (max:10240
// for the custom-order photo and the scene editor's image), through the real
// backend. Far above PHP's 2 MB default, so these fail when php/uploads.ini is
// not loaded. Visual search covers its own 10 MB photo in visual-search.e2e.ts.
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);

async function openCustomOrder({ app, screen }) {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'طلب مخصص').tap();
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible({ timeout: 10_000 });
  await main.getByLabel('نوع المنتج').selectOption('خشب مطعّم بالصدف');
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await main.getByLabel('وصف القطعة المطلوبة').fill('صندوق مجوهرات مطعّم بالصدف');
  return main;
}

/** Sends the custom order with a photo and returns the server's status. */
async function sendCustomOrder({ browser, main }, photo: string) {
  await main.getByRole('button', 'ارفع صورة مرجعية (اختياري)').setInputFiles(photo);
  await expect(main.getByRole('button', `تم اختيار: ${photo.split('/').pop()}`)).toBeVisible();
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

test('a customer sends a custom order with a reference photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = await openCustomOrder({ app, screen });
  const photo = realSizePhoto(SOURCE, 'custom-order-max.png', MAX_PHOTO_BYTES);
  expect(await sendCustomOrder({ browser, main }, photo)).toBe(201);
  await expect(main.getByText(/^تم إنشاء طلبك بنجاح! رقم الطلب: \d+$/)).toBeVisible({ timeout: 10_000 });
});

test('a custom order explains a reference photo the server rejects', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = await sendRejectedCustomOrder({ app, browser, screen });
  await expect(main.getByRole('alert')).toHaveText(PHOTO_ERROR);
  await expect(main.getByText(/^تم إنشاء طلبك بنجاح!/)).toHaveCount(0);
});

// ADR 0027: a judgment a locator cannot state. CI has no model, so it runs with --exclude-tag live-model.
test('a custom order rejection tells the customer what to fix', { session: 'customer', tags: ['live-model'] }, async ({ app, browser, screen, agent }) => {
  const main = await sendRejectedCustomOrder({ app, browser, screen });
  await expect(main.getByText(PHOTO_ERROR)).toBeVisible();
  await agent.assert('An error message on the custom order form tells the customer that the reference photo was not accepted, and says which photo formats and what maximum size are allowed.', { timeout: 120_000 });
});

test('a customer generates a scene from a photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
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
