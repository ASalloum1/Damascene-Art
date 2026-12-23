import { afterEach, test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { toast } from './support/toast.ts';
import { chooseCustomOrder, describeLine, fillOtherLineAndContinue, next, pickProduct, requestLine, stepHeading } from './support/customOrderForm.ts';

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
  await expect(header.getByRole('button', 'Rama قائمة الحساب')).toBeVisible({ timeout: 10_000 });
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'طلب مخصص').tap();
  // The page's own title is its first heading (#179).
  await expect(main.getByRole('heading', 'طلب مخصص', { level: 1 })).toBeVisible({ timeout: 10_000 });

  await chooseCustomOrder(main);

  // Line 1: a catalog product with a note.
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await expect(requestLine(main, 1).getByRole('button', /Mosaic Mirror/)).toBeVisible();
  await describeLine(main, 1, 'بإطار أعرض وألوان أهدأ');
  // The owner (13 Dec 2026): the storefront's text boxes have no resize handle.
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('li[data-line] textarea')).resize)).toBe('none');

  // Line 2: «أخرى», whose description is required.
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await expect(main.getByRole('button', 'إزالة المنتج 2')).toBeVisible();
  await expect(main.getByRole('heading', 'المنتج 2')).toBeVisible();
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
  await expect(main.getByText('$450')).toBeVisible();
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

// #179: the browser's Back used to leave the page from any step and lose everything typed.
test('Back and Forward move between the steps of a custom order and keep what was typed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const described = 'صندوق مطعّم بالصدف بطول 30 سم';
  await app.open('/about');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'طلب مخصص').tap();
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(screen, main, described);
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await next(main, 'مراجعة وإرسال');
  // The step's title is focused below the fixed header, not behind it: one frame after it shows.
  const titleBelowHeader = () => browser.evaluate(() => document.activeElement!.getBoundingClientRect().top
    - document.querySelector('header')!.getBoundingClientRect().bottom);
  await expect.poll(titleBelowHeader).toBeGreaterThan(0);

  await browser.back();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
  await expect(main.getByLabel('الميزانية التقريبية ($)')).toHaveValue('500');
  await browser.back();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(requestLine(main, 1).getByLabel('صِف ما تحتاجه')).toHaveValue(described);
  await browser.forward();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();

  // Forward asks for what «التالي» asks for: a step that is missing something keeps the customer on it.
  await main.getByLabel('الميزانية التقريبية ($)').fill('');
  await browser.forward();
  await expect(main.getByText('يرجى تعبئة الحقول المطلوبة')).toBeVisible();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
  await main.getByLabel('الميزانية التقريبية ($)').fill('650');
  await next(main, 'مراجعة وإرسال');

  // «تعديل» and «السابق» go back in the same history, so they leave no extra steps behind.
  await main.getByRole('button', 'تعديل: المنتج').tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  // Once the page stands still, so a scroll that comes after the title's own is seen too.
  await browser.evaluate(async () => {
    for (let last = NaN, still = 0; still < 20; last = window.scrollY) {
      await new Promise(requestAnimationFrame);
      still = window.scrollY === last ? still + 1 : 0;
    }
  });
  expect(await titleBelowHeader()).toBeGreaterThan(0);
  await main.getByRole('button', 'السابق').tap();
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toBeVisible();
  await browser.back();
  await expect(browser).toHaveURL('/about');
});

test('the header link to the open form adds no step, so Back still goes back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/about');
  await app.open('/custom-order?product=1');
  await expect(stepHeading(main, 'المنتج')).toBeVisible({ timeout: 10_000 });
  await describeLine(main, 1, 'بلون أغمق');
  await next(main, 'الميزانية والصورة');

  await screen.getByRole('banner').getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'طلب مخصص').tap();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
  await main.getByRole('button', 'السابق').tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await browser.back();
  await expect(browser).toHaveURL('/about');
});

test('Back after a custom order is sent leaves the form instead of opening the sent one again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/about');
  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('link', 'طلب مخصص').tap();
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(screen, main, 'إطار مرآة صغير من خشب الجوز');
  await main.getByLabel('الميزانية التقريبية ($)').fill('300');
  await next(main, 'مراجعة وإرسال');
  await main.getByRole('button', 'إرسال الطلب').tap();
  await expect(main.getByRole('heading', 'أُرسل طلبك المخصص')).toBeVisible({ timeout: 10_000 });
  await browser.back();
  await expect(browser).toHaveURL('/about');

  // Coming back opens an empty form, and a step it never reached does not open.
  await browser.forward();
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toBeVisible({ timeout: 10_000 });
  await browser.forward();
  await expect(stepHeading(main, 'ماذا تريد أن تطلب؟')).toBeVisible();
});

// #179: a message shown before the language is switched used to stay in the old language.
test('the messages of a refused step follow a language switch', { session: 'customer' }, async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await main.getByRole('button', 'التالي').tap();
  await expect(main.getByText('يرجى تعبئة الحقول المطلوبة')).toBeVisible();
  await header.getByRole('button', / قائمة الحساب$/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByText('Fill in the required fields')).toBeVisible();
  await expect(main.getByText('Choose a product, or choose Other and describe what you want')).toBeVisible();
  await expect(main.getByText('يرجى تعبئة الحقول المطلوبة')).toHaveCount(0);
});

test('the message of a refused step stays on that step', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(screen, main, 'صندوق مطعّم بالصدف');
  await main.getByRole('button', 'التالي').tap();
  await expect(main.getByText('يرجى تعبئة الحقول المطلوبة')).toBeVisible();
  await main.getByRole('button', 'السابق').tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(main.getByText('يرجى تعبئة الحقول المطلوبة')).toHaveCount(0);
});

// «صِف ما تحتاجه» (owner, 11 Dec 2026): optional on a line with a catalog product,
// required on a line with «أخرى»; the server holds the same rule (StoreSpecialOrderTest).
test('a line description is optional for a catalog product and required for «أخرى», in Arabic and English', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);

  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await pickProduct(screen, main, 2, 'أخرى');
  await main.getByRole('button', 'التالي').tap();
  await expect(requestLine(main, 2).getByText('صِف المنتج الذي تريده')).toBeVisible();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  // Line 1, a catalog product with an empty description, has nothing to fix.
  await expect(requestLine(main, 1).getByRole('alert')).toHaveCount(0);
  await describeLine(main, 2, 'مزهرية نحاسية مطروقة بارتفاع 40 سم');
  await next(main, 'الميزانية والصورة');

  await browser.evaluate(() => localStorage.setItem('damascene.auth.customer.language.v1', 'en'));
  try {
    await app.open('/custom-order');
    await main.getByRole('button', /^A product to your specifications/).tap();
    await expect(main.getByRole('heading', /Product$/)).toBeVisible({ timeout: 10_000 });
    const line = main.getByRole('listitem').filter({ hasText: 'Product 1' });
    await main.getByRole('button', 'Add another product').tap();
    await main.getByRole('button', 'Remove product 2').tap();
    await line.getByRole('button', /^Product/).tap();
    const picker = screen.getByRole('dialog', 'Choose a product');
    // Each product names its category in English too (#327, spec #320 story 29).
    const mirror = picker.getByRole('button', /^Mosaic Mirror/).first();
    await expect(mirror).toContainText('Handmade Decor', { timeout: 10_000 });
    await expect(mirror).not.toContainText('ديكور يدوي');
    await picker.getByRole('button', /^Other/).tap();
    await main.getByRole('button', 'Next').tap();
    await expect(line.getByText('Describe the product you want')).toBeVisible();
    await expect(main.getByRole('heading', /Product$/)).toBeVisible();
  } finally {
    await browser.evaluate(() => localStorage.removeItem('damascene.auth.customer.language.v1'));
  }
});

// #243, ADR 0034: a send that never reaches the server is an operation error, so it shows as a
// Toast with the page's copy, never the browser's «Failed to fetch». The form keeps what was typed,
// and «إرسال الطلب» sends it again (owner, 13 Dec 2026).
test('a custom order that cannot reach the server says so in a Toast and sends again from the kept form', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let offline = true;
  await browser.route('**/api/customers/special-orders', (route) => (offline ? route.abort() : route.continue()));

  await app.open('/custom-order');
  await expect(main.getByRole('heading', 'طلب مخصص')).toBeVisible({ timeout: 10_000 });
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(screen, main, 'صندوق مجوهرات صغير مطعّم بالصدف');
  await main.getByLabel('الميزانية التقريبية ($)').fill('500');
  await next(main, 'مراجعة وإرسال');
  await main.getByRole('button', 'إرسال الطلب').tap();

  const kept = 'ما كتبته محفوظ في النموذج. تحقق من اتصالك بالإنترنت، ثم أعد المحاولة.';
  await expect(toast(screen, kept)).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(kept)).toHaveCount(0);
  await expect(main.getByRole('button', 'أعد المحاولة')).toHaveCount(0);
  await expect(screen.getByText('Failed to fetch')).toHaveCount(0);
  await expect(main.getByText('صندوق مجوهرات صغير مطعّم بالصدف')).toBeVisible();
  await expect(main.getByText('$500')).toBeVisible();

  offline = false;
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  await expect(main.getByRole('button', 'عرض طلباتي')).toBeVisible({ timeout: 10_000 });
  await expect(screen.getByText('Failed to fetch')).toHaveCount(0);
});
