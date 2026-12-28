import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Locator } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { signInAs } from './support/account.ts';
import { budgetField, chooseWholesaleRequest, describeLine, next, pickProduct, pressNext, quantityField, requestLine, reviewed, setQuantity, stepHeading } from './support/customOrderForm.ts';
import { readIn } from './support/header.ts';
import { trouble } from './support/toast.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #259: the wholesale request, through the real backend: products with at least 2 of each, the organization and
// delivery, the budget and notes, then the review. The photo is the largest that StoreSpecialOrderRequest accepts (max:10240).
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);
const MIN_NOTE = 'اطلب 2 على الأقل من كل منتج تختاره. يختلف الحد الأدنى للكمية حسب المنتج، وسيتواصل معك الفريق في أقرب وقت للاتفاق على التفاصيل.';

/** The first of February after the next one: a day that is written out the same way whenever the test runs. */
const DELIVERY = `${new Date().getFullYear() + 2}-02-01`;

async function fillOrganization(main: Locator, name: string, type: string, phone: string, city: string) {
  await main.getByLabel('اسم الجهة').fill(name);
  await main.getByLabel('نوع الجهة').selectOption({ value: type });
  await main.getByLabel('رقم الهاتف للتواصل').fill(phone);
  await main.getByLabel('مدينة التسليم').fill(city);
}

test('a link to the wholesale form explains who it is for, and leads back to its products after sign-in', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order?type=wholesale');
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/طلبات الجملة مخصّصة للشركات والمؤسسات دون الأفراد\./)).toBeVisible();
  await main.getByRole('link', /كمية لمؤسستك/).tap();
  await expect(browser).toHaveURL('/login');
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/custom-order?type=wholesale');
  await expect(browser).toHaveTitle('طلب جملة | Damascene Art');
  await expect(stepHeading(main, 'ماذا تحتاج؟')).toBeVisible();
  await expect(main.getByText('طلب جملة، الخطوة 2 من 5')).toBeVisible();

  await readIn(screen, 'en');
  await expect(main.getByRole('heading', 'What do you need?', { level: 1 })).toBeVisible();
  const line = main.getByRole('group', 'Product 1', { exact: true });
  await expect(line.getByRole('button', /^Choose a product from the shop/)).toBeVisible();
  await expect(main.getByRole('button', 'Add another product')).toBeVisible();
  await expect(line.getByRole('textbox', /^Or describe what you need/)).toBeVisible();
});

test('a signed-in customer sends a wholesale request for two products with the organization, delivery and a photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await expect(main.getByText(/طلبات الجملة مخصّصة للشركات والمؤسسات دون الأفراد\./)).toBeVisible({ timeout: 10_000 });
  await chooseWholesaleRequest(main);
  await expect(main.getByText(MIN_NOTE)).toBeVisible();

  // A product starts at the wholesale minimum of 2.
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await expect(quantityField(main, 1)).toHaveValue('2');
  await setQuantity(main, 1, '40');
  await describeLine(main, 1, 'للممرات والردهة');
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await expect(main.getByRole('button', 'إزالة المنتج 2')).toBeVisible();
  await pickProduct(screen, main, 2, 'Copper Tray');
  await setQuantity(main, 2, '25');
  await expect(main.getByText('مجموع الكميات: 65')).toBeVisible();
  await next(main, 'الجهة والتسليم');

  await fillOrganization(main, 'فندق الياسمين', 'hotel', '+963 944 123 456', 'دمشق');
  await main.getByLabel(/^موعد التسليم المطلوب/).fill(DELIVERY);
  await next(main, 'الميزانية والملاحظات');

  await budgetField(main).fill('35');
  // What the sum is for is asked once there is a sum.
  await main.getByLabel('للمنتج الواحد').check();
  await main.getByLabel('شعار الجهة على المنتجات').check();
  await main.getByLabel('تغليف هدايا').check();
  const photo = realSizePhoto(SOURCE, 'wholesale-max.png', MAX_PHOTO_BYTES);
  await main.getByLabel('أضف صورة').setInputFiles(photo);
  await expect(main.getByText('wholesale-max.png')).toBeVisible();
  await next(main, 'مراجعة وإرسال');

  // The review holds every answer, and each leads back to where it was given.
  await expect(reviewed(browser, 'المنتج 1')).toContainText('Mosaic Mirror');
  await expect(reviewed(browser, 'المنتج 1')).toContainText('للممرات والردهة');
  await expect(reviewed(browser, 'المنتج 1')).toContainText('الكمية: 40');
  await expect(reviewed(browser, 'المنتج 2')).toContainText('Copper Tray');
  await expect(reviewed(browser, 'المنتج 2')).toContainText('الكمية: 25');
  await expect(reviewed(browser, 'اسم الجهة')).toContainText('فندق الياسمين');
  await expect(reviewed(browser, 'نوع الجهة')).toContainText('فندق');
  await expect(reviewed(browser, 'رقم الهاتف للتواصل')).toContainText('+963 944 123 456');
  await expect(reviewed(browser, 'مدينة التسليم')).toContainText('دمشق');
  await expect(reviewed(browser, 'موعد التسليم المطلوب')).toContainText(`1 شباط ${DELIVERY.slice(0, 4)}`);
  await expect(reviewed(browser, 'الميزانية التقريبية')).toContainText('$35 للمنتج الواحد');
  await expect(reviewed(browser, 'ملاحظات على الطلب')).toContainText('شعار الجهة على المنتجات، تغليف هدايا');
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('wholesale-max.png');
  await main.getByRole('button', 'تعديل: مدينة التسليم').tap();
  await expect(stepHeading(main, 'الجهة والتسليم')).toBeVisible();
  await expect(main.getByLabel('مدينة التسليم')).toHaveValue('دمشق');
  await next(main, 'الميزانية والملاحظات');
  await next(main, 'مراجعة وإرسال');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال طلب الجملة').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;
  expect(sent).toMatchObject({
    type: 'wholesale',
    budget: 35,
    budget_basis: 'unit',
    organization: { name: 'فندق الياسمين', type: 'hotel' },
    contact: { phone: '+963 944 123 456' },
    delivery: { date: DELIVERY, city: 'دمشق' },
    customizations: ['logo', 'gift_wrap'],
  });
  expect(sent.items).toHaveLength(2);
  expect(sent.items[0]).toMatchObject({ quantity: 40, description: 'للممرات والردهة' });
  expect(sent.items[0].product.name).toBe('Mosaic Mirror');
  expect(sent.items[1]).toMatchObject({ quantity: 25, description: null });
  expect(sent.photo_url).toMatch(/^\/storage\/special-orders\//);

  await expect(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('status').filter({ hasText: `رقم الطلب #${sent.id}` })).toBeVisible();
  await expect(main.getByRole('link', 'افتح طلبي')).toHaveAttribute('href', `/orders?request=${sent.id}`);
});

test('a wholesale product with a quantity of 1 is refused in Arabic, next to the note about the minimum, and the next step stays closed', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseWholesaleRequest(main);
  await pickProduct(screen, main, 1, 'Copper Tray');
  await setQuantity(main, 1, '1');
  await pressNext(main);
  await expect(requestLine(main, 1).getByText('الحد الأدنى 2 من هذا المنتج')).toBeVisible();
  await expect(quantityField(main, 1)).toBeFocused();
  await expect(trouble(screen, 'يرجى مراجعة الحقول المظللة بالأحمر')).toBeVisible();
  await expect(main.getByText(MIN_NOTE)).toBeVisible();
  await expect(stepHeading(main, 'ماذا تحتاج؟')).toBeVisible();

  // 2 of the product is enough.
  await setQuantity(main, 1, '2');
  await next(main, 'الجهة والتسليم');
});

// #245 (owner, 58): «ملاحظات على الطلب» offers «أخرى», which opens «ملاحظتك». The note is required while «أخرى» is
// ticked, shows in the review, and is sent as the request's `notes`.
test('«أخرى» under «ملاحظات على الطلب» asks for a note, which the review shows and the request keeps', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const note = 'نريد تغليف كل منتجين معاً\nوكتابة اسم الضيف على البطاقة';
  await app.open('/custom-order');
  await chooseWholesaleRequest(main);
  await pickProduct(screen, main, 1, 'Copper Tray');
  await next(main, 'الجهة والتسليم');
  await fillOrganization(main, 'مقهى الياسمين', 'restaurant', '0944123456', 'حلب');
  await next(main, 'الميزانية والملاحظات');

  const field = main.getByRole('textbox', /^ملاحظتك/);
  await expect(field).toHaveCount(0);
  await main.getByRole('group', /^ملاحظات على الطلب/).getByLabel('أخرى').check();
  await expect(field).toBeVisible();

  // An empty note keeps the step open.
  await pressNext(main);
  await expect(main.getByText('اكتب ملاحظتك، أو ألغِ اختيار «أخرى»')).toBeVisible();
  await expect(stepHeading(main, 'الميزانية والملاحظات')).toBeVisible();

  await field.fill(note);
  await next(main, 'مراجعة وإرسال');
  await expect(reviewed(browser, 'ملاحظات على الطلب')).toContainText('أخرى');
  await expect(reviewed(browser, 'ملاحظتك')).toContainText('نريد تغليف كل منتجين معاً');
  await expect(reviewed(browser, 'ملاحظتك')).toContainText('وكتابة اسم الضيف على البطاقة');

  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال طلب الجملة').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;
  expect(sent).toMatchObject({ type: 'wholesale', customizations: ['other'] });
  // The HTML Standard's multipart/form-data encoding sends a text box's line breaks as CRLF.
  expect(sent.notes.replace(/\r\n/g, '\n')).toBe(note);
});
