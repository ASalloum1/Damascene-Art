import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { chooseCustomOrder, describeLine, next, pickProduct, requestLine, stepHeading } from './support/customOrderForm.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #258: the stepped custom-order form (prototype #244 design C at 59788eac), through
// the real backend. The photo is the largest StoreSpecialOrderRequest accepts (max:10240).
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);

test('a signed-in customer sends a custom order with a catalog line, an «أخرى» line and a photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');

  await app.open('/');
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'طلب مخصص').tap();
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible({ timeout: 10_000 });

  await chooseCustomOrder(main);

  // Line 1: a catalog product with a note.
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await expect(requestLine(main, 1).getByRole('button', /Mosaic Mirror/)).toBeVisible();
  await describeLine(main, 1, 'بإطار أعرض وألوان أهدأ');

  // Line 2: «أخرى», whose description is required.
  await main.getByRole('button', 'أضف سطراً').tap();
  await pickProduct(screen, main, 2, 'أخرى');
  await main.getByRole('button', 'التالي').tap();
  await expect(main.getByText('صِف المنتج الذي تريده')).toBeVisible();
  await describeLine(main, 2, 'علبة مجوهرات خشبية مطعّمة بالصدف، 25×15 سم');
  await requestLine(main, 2).getByRole('button', 'زيادة الكمية').tap();
  await next(main, 'الميزانية والصورة');

  await main.getByLabel('الميزانية التقريبية ($)').fill('450');
  const photo = realSizePhoto(SOURCE, 'custom-order-max.png', MAX_PHOTO_BYTES);
  await main.getByLabel('صورة مرجعية').setInputFiles(photo);
  await expect(main.getByText('تم اختيار: custom-order-max.png')).toBeVisible();
  await next(main, 'مراجعة وإرسال');

  // The review lists both lines and the budget, each section with «تعديل».
  await expect(main.getByText('Mosaic Mirror')).toBeVisible();
  await expect(main.getByText('علبة مجوهرات خشبية مطعّمة بالصدف، 25×15 سم')).toBeVisible();
  await expect(main.getByText('مجموع الكميات: 3')).toBeVisible();
  await expect(main.getByText('450 $')).toBeVisible();
  await expect(main.getByRole('button', 'تعديل: المنتج')).toBeVisible();

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;
  expect(sent.items).toHaveLength(2);
  expect(sent.items[0].product.name).toBe('Mosaic Mirror');
  expect(sent.items[1]).toMatchObject({ product: null, quantity: 2 });
  expect(sent.photo_url).toMatch(/^\/storage\/special-orders\//);

  await expect(main.getByRole('heading', 'أُرسل طلبك المخصص')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(`طلب مخصص #${sent.id}`)).toBeVisible();
  await expect(main.getByText('بانتظار الموافقة')).toBeVisible();
});

test('a guest is sent to sign in before the custom order form, then returns to it', async ({ app, browser, screen }) => {
  const customer = credentials.user('customer');
  const main = screen.getByRole('main');

  await app.open('/custom-order');
  await expect(browser).toHaveURL('/login');
  await expect(main.getByRole('heading', 'تسجيل الدخول')).toBeVisible({ timeout: 10_000 });
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toHaveCount(0);

  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/custom-order');
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toBeVisible({ timeout: 10_000 });
});
