import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { chooseWholesaleRequest, next, noteLine, pickProduct, requestLine, setQuantity, stepHeading } from './support/customOrderForm.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #259: the wholesale request («طلب جملة») in the stepped form (prototype #244 design C
// at 59788eac), through the real backend: product lines with at least 2 of each
// product, the organization and delivery, then review and send. The photo is the
// largest StoreSpecialOrderRequest accepts (max:10240).
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);
const MIN_NOTE = 'اطلب 2 على الأقل من كل منتج تختاره. يختلف الحد الأدنى للكمية حسب المنتج، وسيتواصل معك الفريق في أقرب وقت للاتفاق على التفاصيل.';

/** A date `days` from today, as the date input takes it. */
function dateIn(days: number) {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

test('a wholesale form link returns to the product step after sign-in and explains eligibility', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');
  await app.open('/custom-order?type=wholesale');
  await expect(browser).toHaveURL('/login');
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(browser).toHaveURL('/custom-order?type=wholesale');
  await expect(main.getByRole('heading', 'طلب جملة')).toBeVisible();
  await expect(stepHeading(main, 'ماذا تحتاج؟')).toBeVisible();

  const header = screen.getByRole('banner');
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText('Wholesale requests are for businesses and organisations only, excluding individuals.')).toBeVisible();
  await expect(main.getByRole('heading', 'Product 1', { exact: true })).toBeVisible();
  await expect(main.getByRole('button', 'Add another product')).toBeVisible();
  await expect(main.getByLabel('Note on this product')).toBeVisible();
});

test('a signed-in customer sends a wholesale request for two products with the organization, delivery and a photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const delivery = dateIn(40);

  await app.open('/custom-order');
  await chooseWholesaleRequest(main);
  await expect(main.getByRole('heading', 'طلب جملة')).toBeVisible();
  await expect(main.getByText('طلبات الجملة مخصّصة للشركات والمؤسسات دون الأفراد.')).toBeVisible();
  await expect(main.getByText(MIN_NOTE)).toBeVisible();

  // Line 1 starts at the wholesale minimum of 2.
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await expect(requestLine(main, 1).getByLabel('الكمية')).toHaveValue('2');
  await setQuantity(main, 1, '40');
  await noteLine(main, 1, 'للممرات والردهة');
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await expect(main.getByRole('button', 'إزالة المنتج 2')).toBeVisible();
  await pickProduct(screen, main, 2, 'Copper Tray');
  await setQuantity(main, 2, '25');
  await expect(main.getByText('مجموع الكميات: 65')).toBeVisible();
  await next(main, 'الجهة والتسليم');

  await main.getByLabel('اسم الجهة').fill('فندق الياسمين');
  await main.getByLabel('نوع الجهة').selectOption({ value: 'hotel' });
  await main.getByLabel('رقم الهاتف للتواصل').fill('+963 944 123 456');
  await main.getByLabel('مدينة التسليم').fill('دمشق');
  await main.getByLabel('موعد التسليم المطلوب').fill(delivery);
  await main.getByLabel('الميزانية التقريبية ($)').fill('35');
  // The basis radios are visually hidden inside their segment labels: tap the label.
  await main.getByText('للمنتج الواحد').tap();
  await expect(main.getByLabel('للمنتج الواحد')).toBeChecked();
  await main.getByText('شعار الجهة على المنتجات').tap();
  await main.getByText('تغليف هدايا').tap();
  await expect(main.getByLabel('شعار الجهة على المنتجات')).toBeChecked();
  await expect(main.getByLabel('تغليف هدايا')).toBeChecked();
  const photo = realSizePhoto(SOURCE, 'wholesale-max.png', MAX_PHOTO_BYTES);
  await main.getByLabel('صورة مرجعية').setInputFiles(photo);
  await expect(main.getByText('تم اختيار: wholesale-max.png')).toBeVisible();
  await next(main, 'مراجعة وإرسال');

  // The review lists the lines and every organization and delivery field, each section with «تعديل».
  await expect(main.getByText('Mosaic Mirror')).toBeVisible();
  await expect(main.getByText('للممرات والردهة')).toBeVisible();
  await expect(main.getByText('Copper Tray')).toBeVisible();
  await expect(main.getByText('مجموع الكميات: 65')).toBeVisible();
  await expect(main.getByText('فندق الياسمين')).toBeVisible();
  await expect(main.getByText('فندق', { exact: true })).toBeVisible();
  await expect(main.getByText('+963 944 123 456')).toBeVisible();
  await expect(main.getByText('دمشق')).toBeVisible();
  await expect(main.getByText(delivery)).toBeVisible();
  await expect(main.getByText('$35 للمنتج الواحد')).toBeVisible();
  await expect(main.getByText('شعار الجهة على المنتجات، تغليف هدايا')).toBeVisible();
  await expect(main.getByText('wholesale-max.png')).toBeVisible();
  await expect(main.getByRole('button', 'تعديل: الجهة والتسليم')).toBeVisible();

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
    delivery: { date: delivery, city: 'دمشق' },
    customizations: ['logo', 'gift_wrap'],
  });
  expect(sent.items).toHaveLength(2);
  expect(sent.items[0]).toMatchObject({ quantity: 40, description: 'للممرات والردهة' });
  expect(sent.items[0].product.name).toBe('Mosaic Mirror');
  expect(sent.items[1]).toMatchObject({ quantity: 25, description: null });
  expect(sent.photo_url).toMatch(/^\/storage\/special-orders\//);

  await expect(main.getByRole('heading', 'أُرسل طلب الجملة')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(`طلب جملة #${sent.id}`)).toBeVisible();
  await expect(main.getByText('بانتظار الموافقة')).toBeVisible();
});

test('a wholesale line with 1 of its product is refused in Arabic, next to the minimum note, and the details step stays closed', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/custom-order');
  await chooseWholesaleRequest(main);
  await pickProduct(screen, main, 1, 'Copper Tray');
  await setQuantity(main, 1, '1');
  await main.getByRole('button', 'التالي').tap();

  await expect(requestLine(main, 1).getByText('الحد الأدنى 2 من هذا المنتج')).toBeVisible();
  await expect(main.getByRole('alert').filter({ hasText: 'يرجى مراجعة الحقول المظللة بالأحمر' })).toBeVisible();
  await expect(main.getByText(MIN_NOTE)).toBeVisible();
  await expect(stepHeading(main, 'ماذا تحتاج؟')).toBeVisible();
  await expect(stepHeading(main, 'الجهة والتسليم')).toHaveCount(0);

  // 2 of the product is enough.
  await setQuantity(main, 1, '2');
  await next(main, 'الجهة والتسليم');
});

// #245 (owner, 58; ported from the approved prototype form C at 98790447): step 3's
// «ملاحظات على الطلب» offers «أخرى», which opens «ملاحظتك». The note is required while
// «أخرى» is ticked, shows on the review, and is sent as the request's `notes`.
test('«أخرى» under «ملاحظات على الطلب» asks for a note, which the review shows and the request keeps', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const note = 'نريد تغليف كل قطعتين معاً\nوكتابة اسم الضيف على البطاقة';

  await app.open('/custom-order');
  await chooseWholesaleRequest(main);
  await pickProduct(screen, main, 1, 'Copper Tray');
  await next(main, 'الجهة والتسليم');

  await main.getByLabel('اسم الجهة').fill('مقهى الياسمين');
  await main.getByLabel('نوع الجهة').selectOption({ value: 'restaurant' });
  await main.getByLabel('رقم الهاتف للتواصل').fill('0944123456');
  await main.getByLabel('مدينة التسليم').fill('حلب');

  const notes = main.getByRole('group', 'ملاحظات على الطلب');
  await expect(main.getByLabel('ملاحظتك')).toHaveCount(0);
  await notes.getByText('أخرى').tap();
  await expect(notes.getByLabel('أخرى')).toBeChecked();
  await expect(main.getByLabel('ملاحظتك')).toBeVisible();

  // An empty note keeps the step open.
  await main.getByRole('button', 'التالي').tap();
  await expect(main.getByText('اكتب ملاحظتك، أو ألغِ اختيار «أخرى»')).toBeVisible();
  await expect(stepHeading(main, 'الجهة والتسليم')).toBeVisible();

  await main.getByLabel('ملاحظتك').fill(note);
  await next(main, 'مراجعة وإرسال');
  await expect(main.getByText('أخرى', { exact: true })).toBeVisible();
  await expect(main.getByText('ملاحظتك', { exact: true })).toBeVisible();
  await expect(main.getByText(/نريد تغليف كل قطعتين معاً/)).toBeVisible();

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
