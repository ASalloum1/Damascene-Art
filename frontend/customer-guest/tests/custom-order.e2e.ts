import { afterEach, test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { laravelMaxBytes, realSizePhoto, removeRealSizePhotos } from '../../tests/support/realSizePhoto.mjs';
import { signInAs } from './support/account.ts';
import { chooseCustomOrder, budgetField, describeLine, fillOtherLineAndContinue, next, pickProduct, pressNext, productButton, quantityField, requestLine, reviewed, setQuantity, stepHeading, wishField } from './support/customOrderForm.ts';
import { accountButton, goTo, openMenu, readIn } from './support/header.ts';
import { toasts, trouble } from './support/toast.ts';

// Real-size photos are up to 10 MB each; remove them when each test ends.
afterEach(removeRealSizePhotos);

// #258: the form of a custom order, step by step, through the real backend. The photo is the largest that
// StoreSpecialOrderRequest accepts (max:10240).
const SOURCE = 'tests/fixtures/reference.png';
const MAX_PHOTO_BYTES = laravelMaxBytes(10240);
const FILL = 'يرجى تعبئة الحقول المطلوبة';

test('a signed-in customer sends a custom order with a product of the shop, one they describe and a photo at the size limit', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  await goTo(screen, 'طلب مخصص');
  await expect(browser).toHaveTitle('طلب مخصص | Damascene Art');
  await chooseCustomOrder(main);

  // A product of the shop, and what should be different.
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await expect(productButton(main, 1)).toContainText('Mosaic Mirror');
  await expect(wishField(main, 1)).toHaveAccessibleName(/^ماذا نغيّر فيه؟/);
  await describeLine(main, 1, 'بإطار أعرض وألوان أهدأ');
  // The owner (13 Dec 2026): the storefront's text boxes have no resize handle.
  expect(await browser.evaluate(() => getComputedStyle(document.querySelector('main fieldset textarea')!).resize)).toBe('none');

  // One of their own, whose description is required.
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await expect(main.getByRole('button', 'إزالة المنتج 2')).toBeVisible();
  await pickProduct(screen, main, 2, 'أخرى');
  await expect(wishField(main, 2)).toBeFocused();
  await pressNext(main);
  await expect(requestLine(main, 2).getByText('صِف المنتج الذي تريده')).toBeVisible();
  await describeLine(main, 2, 'علبة مجوهرات خشبية مطعّمة بالصدف، 25×15 سم');
  await requestLine(main, 2).getByRole('button', 'زيادة الكمية').tap();
  await expect(main.getByRole('status').filter({ hasText: 'مجموع الكميات: 3' })).toBeVisible();
  await next(main, 'الميزانية والصورة');

  await budgetField(main).fill('450');
  const photo = realSizePhoto(SOURCE, 'custom-order-max.png', MAX_PHOTO_BYTES);
  await main.getByLabel('أضف صورة').setInputFiles(photo);
  await expect(main.getByText('custom-order-max.png')).toBeVisible();
  await next(main, 'مراجعة وإرسال');

  // The review holds every answer, and each leads back to where it was given.
  await expect(reviewed(browser, 'المنتج 1')).toContainText('Mosaic Mirror');
  await expect(reviewed(browser, 'المنتج 1')).toContainText('بإطار أعرض وألوان أهدأ');
  await expect(reviewed(browser, 'المنتج 2')).toContainText('علبة مجوهرات خشبية مطعّمة بالصدف، 25×15 سم');
  await expect(reviewed(browser, 'المنتج 2')).toContainText('الكمية: 2');
  await expect(reviewed(browser, 'الميزانية التقريبية')).toContainText('$450');
  await expect(reviewed(browser, 'صورة مرجعية')).toContainText('custom-order-max.png');
  await expect(main.getByRole('button', 'تعديل: المنتج 1')).toBeVisible();
  // That the request goes out from the account, and that nothing is paid now.
  await expect(main.getByText(/لا تدفع شيئاً الآن\.$/)).toBeVisible();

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

  await expect(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('status').filter({ hasText: `رقم الطلب #${sent.id}` })).toBeVisible();
  await main.getByRole('link', 'افتح طلبي').tap();
  await expect(browser).toHaveURL(`/orders?request=${sent.id}`);
  await expect(main.getByText(`#${sent.id}`).first()).toBeVisible({ timeout: 10_000 });
});

test('a guest sees what can be asked for, signs in for it and comes back to the form', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText(/لذلك تسجّل الدخول أولاً ثم تعود إلى هنا\./)).toBeVisible();
  await main.getByRole('link', /واحد كما تصفه/).tap();
  await expect(browser).toHaveURL('/login');
  await expect(main.getByRole('heading', 'تسجيل الدخول', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/custom-order?type=custom');
  await expect(stepHeading(main, 'المنتج')).toBeVisible({ timeout: 10_000 });
});

// #179: the browser's Back used to leave the page from any step and lose everything typed.
test('Back and Forward move between the steps of a custom order and keep what was typed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const described = 'صندوق مطعّم بالصدف بطول 30 سم';
  await app.open('/about');
  await goTo(screen, 'طلب مخصص');
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(main, described);
  await budgetField(main).fill('500');
  await next(main, 'مراجعة وإرسال');
  // The step's title has the focus below the header, not behind it: one frame after it shows.
  const titleBelowHeader = () => browser.evaluate(() => (document.activeElement?.tagName === 'H1' ? document.activeElement.getBoundingClientRect().top - document.querySelector('header')!.getBoundingClientRect().bottom : NaN));
  await expect.poll(titleBelowHeader).toBeGreaterThan(0);

  await browser.back();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
  await expect(budgetField(main)).toHaveValue('500');
  await browser.back();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(wishField(main, 1)).toHaveValue(described);
  await browser.forward();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();

  // Forward asks for what «التالي» asks for: a step that is missing something keeps the customer on it.
  await budgetField(main).fill('');
  await browser.forward();
  await expect(trouble(screen, FILL)).toBeVisible();
  await expect(main.getByText('اكتب مبلغاً تقريبياً بالدولار، مثل 500')).toBeVisible();
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
  await budgetField(main).fill('650');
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
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible();
  await browser.back();
  await expect(browser).toHaveURL('/about');
});

test('the header link to the open form adds no step, so Back still goes back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/about');
  await app.open('/custom-order?product=1');
  await expect(stepHeading(main, 'المنتج')).toBeVisible({ timeout: 10_000 });
  await expect(productButton(main, 1)).toContainText('Mosaic Mirror', { timeout: 10_000 });
  await describeLine(main, 1, 'بلون أغمق');
  await next(main, 'الميزانية والصورة');

  await goTo(screen, 'طلب مخصص');
  await expect(stepHeading(main, 'الميزانية والصورة')).toBeVisible();
  await main.getByRole('button', 'السابق').tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(wishField(main, 1)).toHaveValue('بلون أغمق');
  await browser.back();
  await expect(browser).toHaveURL('/about');
});

test('Back after a custom order is sent leaves the form instead of opening the sent one again', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/about');
  await goTo(screen, 'طلب مخصص');
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(main, 'إطار مرآة صغير من خشب الجوز');
  await budgetField(main).fill('300');
  await next(main, 'مراجعة وإرسال');
  await main.getByRole('button', 'إرسال الطلب').tap();
  await expect(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await browser.back();
  await expect(browser).toHaveURL('/about');

  // Coming back opens an empty form, and a step it never reached does not open.
  await browser.forward();
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible({ timeout: 10_000 });
  await browser.forward();
  await expect(stepHeading(main, 'نوع الطلب')).toBeVisible();
  await chooseCustomOrder(main);
  await expect(wishField(main, 1)).toHaveValue('');
});

// #179: a message shown before the language is switched used to stay in the old language.
test('the messages of a refused step follow a language switch', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await pressNext(main);
  await expect(trouble(screen, FILL)).toBeVisible();
  await expect(main.getByText('اكتب ما تريده، أو اختر منتجاً من المتجر.')).toBeVisible();
  await readIn(screen, 'en');
  await expect(trouble(screen, 'Fill in the required fields')).toBeVisible();
  await expect(main.getByText('Write what you want, or choose a product from the shop.')).toBeVisible();
  await expect(main.getByText(FILL)).toHaveCount(0);
});

test('the message of a refused step stays on that step', { session: 'customer' }, async ({ app, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(main, 'صندوق مطعّم بالصدف');
  await pressNext(main);
  await expect(trouble(screen, FILL)).toBeVisible();
  await main.getByRole('button', 'السابق').tap();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(main.getByText(FILL)).toHaveCount(0);
});

// The owner, 11 Dec 2026: the words are optional with a product of the shop and required for one that the customer
// describes; the server holds the same rule (StoreSpecialOrderTest).
test('the description is optional for a product of the shop and required for «أخرى», in Arabic and English', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await pickProduct(screen, main, 1, 'Mosaic Mirror');
  await expect(wishField(main, 1)).toHaveAccessibleName(/\(اختياري\)$/);
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await pickProduct(screen, main, 2, 'أخرى');
  await pressNext(main);
  await expect(requestLine(main, 2).getByText('صِف المنتج الذي تريده')).toBeVisible();
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  // The product of the shop, without a word about it, has nothing to fix.
  await expect(wishField(main, 1)).not.toHaveAttribute('aria-invalid', 'true');
  await expect(wishField(main, 2)).toHaveAttribute('aria-invalid', 'true');
  await describeLine(main, 2, 'مزهرية نحاسية مطروقة بارتفاع 40 سم');
  await next(main, 'الميزانية والصورة');

  // A product that is taken off comes back in its place with what was written.
  await main.getByRole('button', 'السابق').tap();
  await main.getByRole('button', 'إزالة المنتج 1').tap();
  await expect(main.getByRole('status').filter({ hasText: 'أزلت المنتج 1 من الطلب.' })).toBeVisible();
  await expect(wishField(main, 1)).toHaveValue('مزهرية نحاسية مطروقة بارتفاع 40 سم');
  await main.getByRole('button', 'أعده إلى الطلب').tap();
  await expect(productButton(main, 1)).toContainText('Mosaic Mirror');
  await setQuantity(main, 1, '٣'); // Arabic digits are read, and written 0-9
  await expect(quantityField(main, 1)).toHaveValue('3');

  await browser.evaluate(() => { localStorage.setItem('damascene.auth.customer.language.v1', 'en'); sessionStorage.clear(); });
  await app.open('/custom-order');
  await main.getByRole('button', /One, as you describe it/).tap();
  await expect(main.getByRole('heading', 'What shall we make for you?', { level: 1 })).toBeVisible({ timeout: 10_000 });
  const line = main.getByRole('group', 'Product 1', { exact: true });
  await main.getByRole('button', 'Add another product').tap();
  await main.getByRole('button', 'Remove product 2').tap();
  await line.getByRole('button', /^Or choose a product like it from the shop/).tap();
  const picker = screen.getByRole('dialog', 'Which product do we start from?');
  await expect(picker.getByRole('button').filter({ hasText: 'Mosaic Mirror' }).first()).toBeVisible({ timeout: 10_000 });
  await picker.getByRole('button', /^Other/).tap();
  await main.getByRole('button', /^Next: /).tap();
  await expect(line.getByText('Describe the product you want')).toBeVisible();
  await expect(main.getByRole('heading', 'What shall we make for you?', { level: 1 })).toBeVisible();
});

// #243: a send that never reaches the server says so beside its button (ADR 0066), never with the browser's «Failed to
// fetch». The form keeps what was typed, and «إرسال الطلب» sends it again (owner, 13 Dec 2026).
test('a custom order that cannot reach the server says so beside the button and sends again from the kept form', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let offline = true;
  await browser.route('**/api/customers/special-orders', (route) => (offline ? route.abort() : route.continue()));

  await app.open('/custom-order');
  await chooseCustomOrder(main);
  await fillOtherLineAndContinue(main, 'صندوق مجوهرات صغير مطعّم بالصدف');
  await budgetField(main).fill('500');
  await next(main, 'مراجعة وإرسال');
  await main.getByRole('button', 'إرسال الطلب').tap();

  const kept = trouble(screen, 'تعذّر إرسال الطلب. ما كتبته محفوظ في النموذج. تحقق من اتصالك بالإنترنت، ثم أعد المحاولة.');
  await expect(kept).toBeVisible({ timeout: 10_000 });
  await expect(toasts(screen)).toHaveCount(0);
  await expect(screen.getByText('Failed to fetch')).toHaveCount(0);
  await expect(reviewed(browser, 'المنتج')).toContainText('صندوق مجوهرات صغير مطعّم بالصدف');
  await expect(reviewed(browser, 'الميزانية التقريبية')).toContainText('$500');

  offline = false;
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders', { timeout: 60_000 }),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  await expect(main.getByRole('link', 'افتح طلبي')).toBeVisible({ timeout: 10_000 });
  await expect(kept).toHaveCount(0);
});

// «منتج باسمك» in the menu (the owner, 28 Dec 2026): the same page at its second step, with the choice of a product open.
const WITH_YOUR_NAME = '/custom-order?type=custom&choose=product';
const choice = (screen: Screen) => screen.getByRole('dialog', 'من أي منتج نبدأ؟');
/** The words of the menu that are marked as the page that is open. */
const marked = (browser: Browser, inside: string) => browser.evaluate((css: string) => [...document.querySelectorAll(`${css} [aria-current]`)].map((one) => one.textContent!.trim()), inside);

test('«منتج باسمك» opens the custom order with the choice of a product open, and Back leaves it in one step', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/about');
  await goTo(screen, 'منتج باسمك');
  await expect(choice(screen)).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL(WITH_YOUR_NAME);
  expect(await browser.evaluate(() => document.querySelector('dialog[open]')!.contains(document.activeElement))).toBe(true);
  // The shop's own order, the newest first, under «أخرى».
  await expect(choice(screen).getByRole('listitem').first()).toBeVisible({ timeout: 10_000 });
  const names = await browser.evaluate(() => [...document.querySelectorAll('dialog[open] :is(.wr-other, .wr-options button) strong')].map((one) => one.textContent!.trim()));
  expect(names.slice(0, 5)).toEqual(['أخرى', 'E2E Sold Out Teapot', 'E2E Scene Gallery Product', 'Limited Quantity Bowl', 'Gift Basket']);

  // Painted tile cannot be engraved, so nothing of it is offered for a name, and who looks for it reads why.
  await expect(choice(screen).getByRole('button').filter({ hasText: 'Ceramic Vase' })).toHaveCount(0);
  await choice(screen).getByRole('searchbox').fill('Ceramic');
  await expect(choice(screen).getByText(/^القيشاني لا يُحفر/)).toBeVisible();
  await expect(choice(screen).getByRole('listitem')).toHaveCount(0);

  // Back with the window open.
  await browser.back();
  await expect(browser).toHaveURL('/about');
  await expect(choice(screen)).toHaveCount(0);

  // Closed without a choice it is the normal step, also after a reload, and only this entry of the menu is marked.
  await goTo(screen, 'منتج باسمك');
  await choice(screen).getByRole('button', 'إغلاق').tap();
  await expect(choice(screen)).toHaveCount(0);
  await expect(stepHeading(main, 'المنتج')).toBeFocused();
  await expect(main.getByRole('group')).toHaveCount(1);
  await screen.getByRole('banner').getByRole('button', 'خدماتنا').tap();
  expect(await marked(browser, 'header.hr .hr-nav')).toEqual(['خدماتنا', 'منتج باسمك']);
  await browser.reload();
  await expect(stepHeading(main, 'المنتج')).toBeVisible({ timeout: 10_000 });
  await expect(choice(screen)).toHaveCount(0);

  // Another press opens it again, and what is chosen there leads to the change that is asked for.
  await goTo(screen, 'منتج باسمك');
  await choice(screen).getByRole('button').filter({ hasText: 'Wooden Box' }).tap();
  await expect(choice(screen)).toHaveCount(0);
  await expect(productButton(main, 1)).toContainText('Wooden Box');
  await expect(productButton(main, 1)).toBeFocused();
  await expect(main.getByRole('textbox', /^ماذا نغيّر فيه؟/)).toBeVisible();
  await expect(main.getByRole('button', 'أرني صورة له')).toBeVisible();
  await expect(main.getByRole('group')).toHaveCount(1);

  // The kind of order that began without it marks its own entry, on a phone too.
  await app.open('/custom-order');
  await screen.getByRole('banner').getByRole('button', 'خدماتنا').tap();
  expect(await marked(browser, 'header.hr .hr-nav')).toEqual(['خدماتنا', 'طلب مخصص']);
  await browser.setViewport({ width: 390, height: 844 });
  const sheet = await openMenu(screen);
  expect(await marked(browser, '.hr-sheet .hr-names')).toEqual(['طلب مخصص']);
  await sheet.getByRole('link', 'منتج باسمك').tap();
  await expect(choice(screen)).toBeVisible({ timeout: 10_000 });
});

test('«منتج باسمك» keeps an order that was begun and adds the product to it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/custom-order?type=custom');
  await describeLine(main, 1, 'علبة صغيرة لخاتم');
  await goTo(screen, 'منتج باسمك');
  await choice(screen).getByRole('button', 'إغلاق').tap();
  await expect(main.getByRole('group')).toHaveCount(1);
  await expect(wishField(main, 1)).toHaveValue('علبة صغيرة لخاتم');

  await goTo(screen, 'منتج باسمك');
  await choice(screen).getByRole('button').filter({ hasText: 'Wooden Box' }).tap();
  await expect(wishField(main, 1)).toHaveValue('علبة صغيرة لخاتم');
  await expect(productButton(main, 2)).toContainText('Wooden Box');
  await expect(productButton(main, 2)).toBeFocused();
  await next(main, 'الميزانية والصورة');
  await browser.back();
  await expect(productButton(main, 2)).toContainText('Wooden Box');
  await expect(choice(screen)).toHaveCount(0);
});

test('a guest who presses «منتج باسمك» comes back to the open choice after signing in', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/about');
  await goTo(screen, 'منتج باسمك');
  await main.getByRole('link', /واحد كما تصفه/).tap();
  await expect(browser).toHaveURL('/login');
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL(WITH_YOUR_NAME);
  await expect(choice(screen)).toBeVisible({ timeout: 10_000 });
});
