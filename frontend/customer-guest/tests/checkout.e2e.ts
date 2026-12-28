import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { signInAs } from './support/account.ts';
import { chooseCountry, fillAddress } from './support/address.ts';
import { openCartDatabase } from './support/cart-database.ts';
import { confirmButton, orderPlaced, stepTitle } from './support/checkout.ts';
import { addProductToCart, customerRequest, emptyCart } from './support/customer-api.ts';
import { accountButton, cartLink, fromAccount, goTo, readIn } from './support/header.ts';
import { saveLook } from './support/looks.ts';
import { lines, noteBox } from './support/note-box.ts';
import { expectLimitHint, expectNoLimitHint } from './support/order-limit-hint.ts';
import { focusedText, orderTitle, receipt } from './support/orders.ts';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { toasts, trouble } from './support/toast.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php (new_price 42) and
// CustomerActivitySeeder.php (the demo customer's only address). Somebody with one address, a name and a
// phone starts at the third step of the checkout, where the order is confirmed.
const PRODUCT = 'Wooden Box';
const SEEDED_ADDRESS = /Bab Touma Street، Damascus، (10011، )?(Syria|سوريا)/;
const PAYS_COURIER = 'أجرة التوصيل غير محسوبة هنا: تدفعها للمندوب عند الاستلام، ولا نعرف مبلغها قبل ذلك.';
const PRICE_REVIEW_LABEL = 'أوافق على الأسعار المحدثة قبل تأكيد الطلب';
const PRICE_REVIEW_ERROR = 'تغيّرت أسعار السلة. راجع الأسعار الحالية ووافق عليها قبل إتمام الطلب.';
const SERVER_ERROR = 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.';
const SUMMARY = '**/api/customers/cart-summary', ADDRESSES = '**/api/customers/addresses';

const mainOf = (screen: Screen) => screen.getByRole('main');
/** What the order costs, beside its steps. */
const bill = (screen: Screen) => mainOf(screen).getByRole('complementary', /^(الحساب|The bill)$/);
/** The answers of the first two steps, each with the button that opens its step again. */
const goesTo = (screen: Screen) => mainOf(screen).getByRole('listitem').filter({ has: screen.getByRole('button', /^(غيّر العنوان|Change the address)$/) });
const receivedBy = (screen: Screen) => mainOf(screen).getByRole('listitem').filter({ has: screen.getByRole('button', /^(غيّر المستلم أو أضف ملاحظة|Change the person or add a note)$/) });
const change = (screen: Screen, what: 'غيّر العنوان' | 'غيّر المستلم أو أضف ملاحظة') => mainOf(screen).getByRole('button', what).tap();
/** One product of the order: an entry inside the entry of the third step. */
const line = (screen: Screen, name: string) => mainOf(screen).getByRole('listitem').getByRole('listitem').filter({ hasText: name });

const layout = (browser: Browser) => browser.evaluate(() => ({ dir: getComputedStyle(document.documentElement).direction, wider: document.documentElement.scrollWidth > window.innerWidth }));
/** The field that has the keyboard, whether it is marked as wrong, and whether it is in sight under the header. */
const focusedField = (browser: Browser) => browser.evaluate(() => {
  const field = document.activeElement as HTMLInputElement, { top, bottom } = field.getBoundingClientRect();
  return { name: field.name ?? field.tagName, invalid: field.getAttribute('aria-invalid'), seen: top >= document.querySelector('header')!.getBoundingClientRect().bottom && bottom <= window.innerHeight };
});
const wrongField = (name: string) => ({ name, invalid: 'true', seen: true });

priceChangeTest('a signed-in customer buys a product and finds the order in My orders', { session: 'customer', timeout: 120_000 }, async ({ app, browser, screen, changeProductPrice }) => {
  const main = mainOf(screen);
  await app.open('/');
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT, 60);

  // Add the product from the shop.
  await goTo(screen, 'المتجر');
  await main.getByRole('link', new RegExp(PRODUCT)).first().tap();
  await expect(main.getByRole('heading', PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByText('$60', { exact: true }).first()).toBeVisible();
  await main.getByRole('button', 'أضف إلى السلة').tap();
  await expect(main.getByText(/^صار في سلتك\./)).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT, 55);

  // The cart shows the price of now, not the one at which the product was added.
  await cartLink(screen, 1).tap();
  await expect(main.getByRole('heading', 'سلتك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('listitem').filter({ hasText: PRODUCT })).toContainText('$55');
  expect.soft(await layout(browser)).toEqual({ dir: 'rtl', wider: false });
  await main.getByRole('link', 'إتمام الطلب').tap();
  await expect(main.getByRole('heading', 'إتمام الطلب', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });

  // What is known already is not asked again: the saved name and phone, and the only address.
  await expect.soft(goesTo(screen)).toContainText(SEEDED_ADDRESS);
  await expect.soft(receivedBy(screen)).toContainText('Rama');
  await expect.soft(line(screen, PRODUCT)).toContainText(/\$55\s*الكمية 1/);
  // «الدفع عند الاستلام» is the only way of paying, and has this name everywhere (#298).
  await expect.soft(bill(screen)).toContainText('الدفع عند الاستلام: لا تدفع شيئاً الآن. تدفع ثمن طلبك نقداً عند وصوله إليك.');
  await expect.soft(bill(screen)).toContainText(PAYS_COURIER);
  // Owner (#298): one total, with no subtotal or shipping in it. The courier is paid on delivery.
  await expect.soft(bill(screen).getByRole('definition')).toHaveText(['$55', '$55']);
  await expect.soft(main).not.toContainText(/سريع|تغليف|7-12|3-5|أيام|\$35(?!\d)/);
  expect.soft(await layout(browser)).toEqual({ dir: 'rtl', wider: false });
  await readIn(screen, 'en');
  await expect.soft(bill(screen)).toContainText('Cash on delivery: You pay nothing now. Pay in cash when your order arrives.');
  await readIn(screen, 'ar');

  // The price changed since the product was added, so nothing is sent before the customer accepts the new one.
  const checkout = '**/api/customers/checkout';
  let orders = 0;
  await browser.route(checkout, (route) => { orders += 1; return route.continue(); });
  const accept = main.getByRole('checkbox', PRICE_REVIEW_LABEL);
  await expect(accept).toBeVisible();
  await expect.soft(accept).not.toBeChecked();
  await confirmButton(screen).tap();
  await expect.soft(trouble(screen, PRICE_REVIEW_ERROR)).toBeVisible();
  await expect.soft(accept).toBeFocused();
  expect.soft(orders).toBe(0);

  // A second change after that takes the acceptance back: the page reads the prices again and asks again.
  await accept.check();
  await expect.soft(trouble(screen, PRICE_REVIEW_ERROR)).toHaveCount(0);
  await changeProductPrice(PRODUCT, 60);
  await confirmButton(screen).tap();
  await expect.soft(trouble(screen, PRICE_REVIEW_ERROR)).toBeVisible({ timeout: 10_000 });
  await expect.soft(accept).not.toBeChecked();
  await expect.soft(line(screen, PRODUCT)).toContainText(/\$60\s*الكمية 1/);
  await expect.soft(bill(screen)).toContainText(/المجموع\s*\$60(?![\d.])/);
  await accept.check();

  // An unsupported way of paying, sent to the real checkout. There is no field for it.
  await browser.unroute(checkout);
  await browser.route(checkout, (route) => route.continue({ postData: JSON.stringify({ ...JSON.parse(route.request.postData!), payment_method: 'credit_card' }) }));
  const refused = browser.waitForResponse(checkout);
  await confirmButton(screen).tap();
  expect((await refused).status).toBe(422);
  await expect.soft(trouble(screen, 'طريقة الدفع غير متاحة، حدّث الصفحة ثم أعد المحاولة.')).toBeVisible();
  await browser.unroute(checkout);

  // The confirmation shows the order that the server returned.
  await confirmButton(screen).tap();
  await expect(orderPlaced(screen)).toBeVisible({ timeout: 10_000 });
  const number = (await orderPlaced(screen).textContent())!.match(/ORD-\d{8}-\d{4}/)![0];
  await expect.soft(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible();
  await expect.soft(main.getByRole('definition').filter({ hasText: PRODUCT })).toContainText(/^Wooden Box\s*\$60$/);
  await expect.soft(main.getByText(/الإجمالي\s*\$60\s*تدفعه عند الاستلام، بالإضافة إلى أجرة توصيل المندوب\./)).toBeVisible();
  await expect.soft(cartLink(screen, 0)).toBeVisible({ timeout: 10_000 });

  // The new order is in «طلباتي», with the same total as the cart, the checkout and the confirmation.
  await app.open('/orders');
  const mine = main.getByRole('listitem').filter({ hasText: number });
  await expect.soft(mine).toContainText('$60', { timeout: 10_000 });
  await mine.getByRole('link', `افتح الطلب ${number}`).tap();
  await expect.soft(orderTitle(screen, 'وصلنا طلبك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(receipt(screen)).toContainText(new RegExp(`${number}[\\s\\S]*${PRODUCT}\\s*\\$60\\s*الإجمالي\\s*\\$60(?![\\d.])`));
  await expect.soft(main.getByText('الدفع عند الاستلام', { exact: true })).toBeVisible();
  await expect.soft(main.getByRole('list', 'مراحل الطلب').getByRole('button', 'وصلنا طلبك')).toHaveAttribute('aria-current', 'step');
  await expect.soft(main).not.toContainText('ل.س');

  // It is also what the account page opens with.
  await fromAccount(screen, 'حسابي');
  await expect.soft(main.getByRole('region', 'طلبك الآن').getByRole('link', `افتح الطلب ${number}`)).toBeVisible({ timeout: 10_000 });
});

test('a customer reviews an inventory shortage, adjusts the quantity, and confirms the order', { timeout: 120_000 }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const name = 'Limited Quantity Bowl', digits = /\p{Number}/u;
  await app.open('/login');
  await signInAs(screen, 'stockCheckout');
  await expect(accountButton(screen)).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/account'); // the header knows the customer a moment earlier

  // The cart says that there is not enough, without telling how many there are, and leads no further.
  await cartLink(screen).tap();
  await expect(main.getByRole('heading', 'سلتك')).toBeVisible();
  const shortage = main.getByText(/^الكمية المطلوبة غير متوفرة حالياً\. خفّض الكمية أو تواصل معنا$/);
  await expect(shortage).toBeVisible({ timeout: 10_000 });
  const contact = shortage.getByRole('link', 'تواصل معنا');
  await expect(contact).toHaveAttribute('href', /^\/contact\?product=[1-9]\d*$/);
  const contactUrl = (await contact.getAttribute('href'))!;
  await expectNoLimitHint(main);
  const goOn = main.getByRole('link', 'إتمام الطلب');
  await expect.soft(goOn).toHaveCount(0);
  await expect.soft(main.getByRole('alert')).toHaveText('خفّض كمية المنتجات المشار إليها أولاً.');

  // Whoever has the checkout open already learns the same from the server.
  await app.open('/checkout');
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  await expect.soft(bill(screen)).toContainText('$475');
  const [refusal] = await Promise.all([browser.waitForResponse('**/api/customers/checkout'), confirmButton(screen).tap()]);
  expect(refusal.status).toBe(409);
  expect.soft(JSON.stringify(await refusal.json())).not.toMatch(/"(available_quantity|requested_quantity|amount)":/);
  const conflict = main.getByRole('alert').filter({ hasText: name });
  await expect(conflict).toBeVisible({ timeout: 10_000 });
  await expect.soft(conflict).toContainText('الكمية المطلوبة غير متوفرة حالياً');
  await expect.soft(conflict).not.toContainText(digits);
  await expect.soft(conflict.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', contactUrl);
  await expect.soft(toasts(screen)).toHaveCount(0);
  await expectNoLimitHint(main);
  await readIn(screen, 'en');
  await expect.soft(conflict).toContainText('The requested quantity is unavailable.');
  await expect.soft(conflict).not.toContainText(digits);
  await expect.soft(conflict.getByRole('link', 'contact us')).toHaveAttribute('href', contactUrl);
  await expect.soft(conflict.getByRole('link', 'Back to cart and choose a quantity')).toBeVisible();
  await readIn(screen, 'ar');

  await conflict.getByRole('link', 'العودة للسلة واختيار الكمية').tap();
  await expect(main.getByRole('heading', 'سلتك')).toBeVisible();
  const quantity = main.getByRole('group', `كمية ${name}`), fewer = quantity.getByRole('button', 'أقل');
  await fewer.tap();
  await expect(quantity).toContainText('4');
  await expect.soft(shortage).toBeVisible();
  await fewer.tap();
  await expect(quantity).toContainText('3');
  await expect.soft(shortage).toHaveCount(0);
  await fewer.tap();
  await expect(quantity).toContainText('2');

  await goOn.tap();
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  await readIn(screen, 'en');
  await expect.soft(bill(screen)).toContainText('Delivery is not included here: you pay the courier when your order arrives, and the amount is not known before.');
  await expect.soft(main).not.toContainText(/express|wrapping|packaging|days|تغليف|سريع|\$35(?!\d)/i);
  await expect.soft(line(screen, name)).toContainText(/\$95 each\s*\$190\s*Quantity 2/);
  await expect.soft(bill(screen).getByRole('definition')).toHaveText(['$190', '$190']);
  await main.getByRole('button', 'Confirm order').tap();

  await expect(main.getByRole('status').filter({ hasText: 'Thank you! Your order is confirmed' })).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('definition').filter({ hasText: name })).toContainText(/× 2\s*\$190$/);
  await expect.soft(main.getByText(/Total\s*\$190\s*You pay it when it arrives, plus the courier's delivery fee\./)).toBeVisible();
});

// Pressed before the profile was in, the button called the empty name and phone wrong, and the messages stayed
// under the fields when the profile filled them (first GitHub run of #398).
test('the order waits for the saved name and phone, and still goes on when they cannot load', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const profile = '**/api/customers/profile';
  await app.open('/');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT);
  try {
    const held = Promise.withResolvers<void>();
    await browser.route(profile, async (route) => { await held.promise; await route.continue(); });
    // The cart comes after the addresses, so its number in the header says that only the profile is still missing.
    const addresses = browser.waitForResponse(ADDRESSES);
    await browser.route(SUMMARY, async (route) => { await addresses; await route.continue(); });
    await app.open('/checkout');
    await expect(cartLink(screen, 1)).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByRole('status')).toHaveText('تصل سلتك وعناوينك…');
    await expect.soft(stepTitle(screen, 'من يستلم الطلب؟')).toHaveCount(0);
    held.resolve();
    await expect(receivedBy(screen)).toContainText('Rama', { timeout: 10_000 });
    await expect.soft(main.getByRole('alert')).toHaveCount(0);
    await expect.soft(confirmButton(screen)).toBeEnabled();
    await browser.unrouteAll();

    // Without the profile the customer types the three fields.
    await browser.route(profile, (route) => route.fulfill({ status: 500, json: { message: 'Server error.' } }));
    await app.open('/checkout');
    await expect(stepTitle(screen, 'من يستلم الطلب؟')).toBeVisible({ timeout: 10_000 });
    await expect.soft(main.getByText('لم نستطع تحميل اسمك ورقم هاتفك، اكتبهما هنا.')).toBeVisible();
    await main.getByRole('button', 'تابع إلى مراجعة الطلب').tap();
    for (const missing of ['يرجى إدخال الاسم الأول', 'يرجى إدخال اسم العائلة', 'يرجى إدخال رقم هاتف صحيح']) await expect.soft(main.getByText(missing)).toBeVisible();
    await main.getByLabel('الاسم الأول').fill('Huda');
    await main.getByLabel('اسم العائلة').fill('Haddad');
    await main.getByLabel('رقم الهاتف').fill('0999000402');
    await main.getByRole('button', 'تابع إلى مراجعة الطلب').tap();
    await expect.soft(receivedBy(screen)).toContainText('Huda Haddad، 0999000402');
    // What was typed is what is sent.
    const sent = Promise.withResolvers<Record<string, unknown>>();
    await browser.route('**/api/customers/checkout', (route) => { sent.resolve(JSON.parse(route.request.postData!)); return route.fulfill({ status: 500, json: {} }); });
    await confirmButton(screen).tap();
    expect.soft(await sent.promise).toMatchObject({ first_name: 'Huda', last_name: 'Haddad', phone: '0999000402' });
  } finally {
    await browser.unrouteAll();
    await emptyCart(browser);
  }
});

test('checkout reports every product over its limit and offers help once per product', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/');
  await emptyCart(browser);
  const db = openCartDatabase();
  try {
    for (const name of ['Wall Hanging', 'Copper Tray']) await addProductToCart(browser, name);
    const cart = async () => (await customerRequest(browser, '/api/customers/cart-summary')).body.data.product_carts;
    // A cart from before one product had one line (#419) can still hold two.
    db.prepare(`INSERT INTO product_carts (cart_id, product_id, count, sum_price, created_at, updated_at)
      SELECT cart_id, product_id, count, sum_price, created_at, updated_at FROM product_carts WHERE id = ?`)
      .run((await cart()).find((item: { product: { name: string } }) => item.product.name === 'Wall Hanging').id);
    const products = new Map<string, { id: number; product_id: number; max_quantity: number }>();
    for (const item of await cart()) products.set(item.product.name, item);
    expect(products.size).toBe(2);
    for (const [name, item] of products) {
      const count = item.max_quantity + (name === 'Wall Hanging' ? 0 : 1);
      db.prepare('UPDATE product_carts SET count = ?, sum_price = ? * sum_price WHERE id = ?').run(count, count, item.id);
    }
    await app.open('/checkout');
    await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
    const [response] = await Promise.all([browser.waitForResponse('**/api/customers/checkout'), confirmButton(screen).tap()]);
    expect(response.status).toBe(422);
    const alert = main.getByRole('alert').filter({ hasText: 'راجع الكميات' });
    await expect(alert).toBeVisible({ timeout: 10_000 });
    await expect.soft(alert.getByRole('listitem')).toHaveCount(2);
    for (const [name, item] of products) {
      const warning = `الحد الأقصى لهذا المنتج في الطلب الواحد هو \u2068${item.max_quantity}\u2069.`;
      await expect.soft(alert.getByRole('listitem').filter({ hasText: name })).toContainText(warning);
      // Beside the product in the order too, once even when the cart holds two lines of it.
      const own = line(screen, name);
      await expect(own).toHaveCount(1);
      await expect.soft(own).toContainText(warning);
      const link = await expectLimitHint(own, `تحتاج أكثر من ${item.max_quantity}؟ تواصل معنا`);
      await expect.soft(link).toHaveAttribute('href', `/contact?product=${item.product_id}`);
    }
    await expect.soft(main.getByRole('link', 'تواصل معنا')).toHaveCount(2);
  } finally {
    db.close();
    await emptyCart(browser);
  }
});

test('a saved cart above the new order limit survives checkout refusal and can be lowered', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT);
  const summary = async () => (await customerRequest(browser, '/api/customers/cart-summary')).body.data;
  const saved = (await summary()).product_carts[0];
  // Simulate a line saved before the global limit was lowered.
  const limit = saved.max_quantity, excess = limit + 1;
  const db = openCartDatabase();
  try {
    db.prepare('UPDATE product_carts SET count = ?, sum_price = ? * sum_price WHERE id = ?').run(excess, excess, saved.id);
    await app.open('/cart');
    const quantity = main.getByRole('group', `كمية ${PRODUCT}`), more = quantity.getByRole('button', 'أكثر');
    await expect(quantity).toContainText(String(excess), { timeout: 10_000 });
    const warning = main.getByText(`الحد الأقصى لهذا المنتج في الطلب الواحد هو \u2068${limit}\u2069.`, { exact: false });
    await expect.soft(warning).toBeVisible();
    await expect.soft(more).toBeDisabled();
    await expectLimitHint(main, `تحتاج أكثر من ${limit}؟ تواصل معنا`);
    await expect.soft(main.getByRole('link', 'إتمام الطلب')).toHaveCount(0);

    await app.open('/checkout');
    await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
    const [response] = await Promise.all([browser.waitForResponse('**/api/customers/checkout'), confirmButton(screen).tap()]);
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({ code: 'cart_quantity_limit', max_quantity: limit });
    expect((await summary()).count).toBe(excess);
    const alert = main.getByRole('alert').filter({ hasText: PRODUCT });
    await expect.soft(alert).toContainText(`الحد الأقصى لهذا المنتج في الطلب الواحد هو \u2068${limit}\u2069.`);
    await expectLimitHint(main, `تحتاج أكثر من ${limit}؟ تواصل معنا`);
    await readIn(screen, 'en');
    await expect.soft(alert).toContainText(`The per-order limit for this product is \u2068${limit}\u2069.`);
    await expectLimitHint(main, `Need more than ${limit}? Contact us`);
    await readIn(screen, 'ar');
    await alert.getByRole('link', 'العودة للسلة واختيار الكمية').tap();
    await quantity.getByRole('button', 'أقل').tap();
    await expect(quantity).toContainText(String(limit));
    await expect.soft(warning).toHaveCount(0);
    await expect.soft(more).toBeDisabled();
    await expectLimitHint(main, `تحتاج أكثر من ${limit}؟ تواصل معنا`);
    await expect.soft(main.getByRole('link', 'إتمام الطلب')).toBeVisible();
  } finally {
    db.close();
    await emptyCart(browser);
  }
});

const NOTE_BOX = [
  { language: 'ar', word: 'سطر', change: 'غيّر المستلم أو أضف ملاحظة', label: 'ملاحظات على الطلب (اختياري)', next: 'تابع إلى مراجعة الطلب', confirm: 'تأكيد الطلب', error: 'الملاحظات غير صالحة', long: 'اتصل بي قبل التوصيل بساعة من فضلك. ' },
  { language: 'en', word: 'Line', change: 'Change the person or add a note', label: 'Order notes (optional)', next: 'Continue to the review', confirm: 'Confirm order', error: 'Check the order notes.', long: 'Please call me one hour before delivery. ' },
] as const;

for (const words of NOTE_BOX) {
  test(`the order notes box grows with its text and keeps it when the order is refused (${words.language})`, { session: 'customer' }, async ({ app, browser, screen }) => {
    const main = mainOf(screen);
    const { language, word } = words, note = main.getByLabel(words.label), checkout = '**/api/customers/checkout';
    const box = () => noteBox(browser, 'note', word);
    await app.open('/');
    await emptyCart(browser);
    await addProductToCart(browser, PRODUCT);
    await saveLook(browser, language, 'light');
    try {
      for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
        await browser.setViewport(viewport);
        await app.open('/checkout');
        await main.getByRole('button', words.change).tap({ timeout: 10_000 });
        await expect(note).toBeVisible();
        const empty = await box();
        expect.soft(empty.scrolls).toBe(false);
        // One line at first, and a longer note is seen whole.
        await note.fill(lines(1, word));
        expect.soft((await box()).height).toBe(empty.height);
        await note.fill(lines(8, word));
        const grown = await box();
        expect.soft(Math.abs(grown.lines - 8), JSON.stringify(grown)).toBeLessThanOrEqual(0.1);
        expect.soft(grown.scrolls).toBe(false);
        // A very long one scrolls inside its box, so that the button under it stays near.
        await note.fill(lines(60, word));
        const full = await box();
        expect.soft(full.scrolls).toBe(true);
        expect.soft(full.height).toBeLessThan(viewport.height * 0.6);
        await note.fill('');
        expect.soft((await box()).height).toBe(empty.height);
      }

      // The same text needs more lines on a phone than on a computer, and none may be hidden.
      await note.fill(words.long.repeat(12).trim());
      const phone = await box();
      expect.soft(phone.scrolls).toBe(false);
      await browser.setViewport({ width: 1280, height: 900 });
      expect.soft((await box()).lines).toBeLessThan(phone.lines - 0.9);
      await browser.setViewport({ width: 390, height: 844 });
      expect.soft((await box()).height).toBe(phone.height);

      // The server refuses a note that is not text, and the page opens the step of the note and names the field.
      await note.fill(lines(3, word));
      await main.getByRole('button', words.next).tap();
      await expect.soft(receivedBy(screen)).toContainText(lines(3, word));
      await browser.route(checkout, (route) => route.continue({ postData: JSON.stringify({ ...JSON.parse(route.request.postData!), note: [lines(3, word)] }) }));
      const refused = browser.waitForResponse(checkout);
      await main.getByRole('button', words.confirm).tap();
      expect((await refused).status).toBe(422);
      await expect.soft(main.getByText(words.error)).toBeVisible({ timeout: 10_000 });
      await expect.soft(note).toHaveValue(lines(3, word));
      await expect.poll(() => focusedField(browser)).toEqual(wrongField('note'));
    } finally {
      await browser.unroute(checkout);
      await emptyCart(browser);
    }
  });
}

// #179: the checkout with a stand-in cart and addresses, for what the seeded customer cannot show.
const cartOf42 = (charges: { discount: number; total: number } = { discount: 0, total: 42 }) => ({ data: {
  cart: { id: 9200, coupon_name: charges.discount ? 'WELCOME10' : null, total_price_before_coupon: 42, total_price_after_coupon: charges.total },
  items_count: 1, products_count: 1, subtotal: 42, ...charges, price_review_required: false, shipping_cost: 0, wrapping_cost: 0,
  payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', payment_method_label_en: 'Cash on delivery',
  product_carts: [{ id: 9201, product_id: 1, count: 1, sum_price: 42, current_unit_price: 42, current_sum_price: 42, in_stock: true, quantity_available: true, customer_visible: true, max_quantity: 10,
    product: { id: 1, name: PRODUCT, image: '/storage/wooden-box.jpg', new_price: 42 } }],
} });
const savedAddress = (street: string) => ({ id: 9301, street, city: 'Damascus', zip_code: null, country: 'SY', is_domestic: true });

// #243: the address form inside the checkout shows Arabic words for the server's 422.
test('the checkout address form shows Arabic copy when the server refuses the address', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const save = main.getByRole('button', 'احفظ العنوان وتابع'), code = main.getByLabel('الرمز البريدي (اختياري)');
  // One line in the cart, so the checkout shows its form; the address request stays real.
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await app.open('/checkout');
  await expect(goesTo(screen)).toContainText(SEEDED_ADDRESS, { timeout: 10_000 });
  await change(screen, 'غيّر العنوان');
  await main.getByRole('radio', /عنوان آخر/).check();
  // A country with postal codes: Syria has none.
  await chooseCountry(screen, 'ألمانيا');
  await fillAddress(screen, { city: 'Berlin', street: 'Hauptstrasse 1' });
  await code.fill('1'.repeat(256));
  await save.tap();
  await expect.soft(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toBeVisible({ timeout: 10_000 });
  await expect.soft(code).toHaveAttribute('aria-invalid', 'true');
  await expect.soft(main).not.toContainText('Validation failed');

  await readIn(screen, 'en');
  await expect.soft(main.getByText('Shorten the postal code and try again.')).toBeVisible();
  await expect.soft(main.getByRole('combobox', /^Country/)).toContainText('Germany');
  await expect.soft(main.getByLabel('Postal code (optional)')).toHaveAttribute('aria-invalid', 'true');
  await readIn(screen, 'ar');

  // A failure that names no field is said beside the button.
  await browser.route(ADDRESSES, (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 500, json: { message: 'Unable to store address right now.' } })
    : route.fallback()));
  await code.fill('12345');
  await save.tap();
  await expect.soft(trouble(screen, SERVER_ERROR)).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByText('الرمز البريدي طويل جداً، اختصره ثم أعد المحاولة.')).toHaveCount(0);
  await expect.soft(screen.getByText(/Unable to store/)).toHaveCount(0);
  await readIn(screen, 'en');
  await expect.soft(trouble(screen, 'Something went wrong on the server. Try again shortly.')).toBeVisible();
  await expect.soft(main.getByRole('heading', 'Where does your order go?', { level: 2 })).toBeVisible();
});

test('on a phone the customer meets the total, then the payment, then the confirm button', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/checkout');
  await expect(confirmButton(screen)).toBeEnabled({ timeout: 10_000 });
  const read = () => browser.evaluate(() => {
    const aside = document.querySelector('main aside')!, all = (selector: string, text: string) => [...document.querySelectorAll<HTMLElement>(selector)].find((item) => item.textContent?.trim().startsWith(text))!;
    const parts = {
      review: all('main h2', 'راجع طلبك وأكّده'), product: all('main ol li li', 'Wooden Box'), total: all('main aside dt', 'المجموع'), payment: all('main aside p', 'الدفع عند الاستلام'), confirm: all('main aside button', 'تأكيد الطلب'),
    };
    const names = Object.keys(parts) as (keyof typeof parts)[], top = (name: keyof typeof parts) => parts[name].getBoundingClientRect().top;
    return {
      inPage: [...names].sort((a, b) => (parts[a].compareDocumentPosition(parts[b]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)),
      downTheScreen: [...names].sort((a, b) => top(a) - top(b)),
      // The bill stands after the products and covers none of them, wherever the page is scrolled to.
      after: aside.getBoundingClientRect().top >= parts.product.getBoundingClientRect().bottom,
      wider: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  const order = ['review', 'product', 'total', 'payment', 'confirm'], right = { inPage: order, downTheScreen: order, after: true, wider: false };
  expect(await read()).toEqual(right);
  // The line with the total over the steps leads down to the button.
  await mainOf(screen).getByRole('button', /المجموع \$42 إلى التأكيد/).tap();
  await expect(confirmButton(screen)).toBeFocused();
  expect(await read()).toEqual(right);
});

// Owner, 28 Dec 2026: the bill is the shop's own receipt, a light paper in the dark theme too.
test('the bill is the receipt of the shop on the cart and at checkout, and its button is always within reach', { session: 'customer', timeout: 90_000 }, async ({ app, browser, screen }) => {
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  const read = () => browser.evaluate(() => {
    const aside = document.querySelector('main aside.bill')!, inner = aside.querySelector('.bill-in')!, button = inner.querySelector('.solid')!, logo = aside.querySelector<HTMLImageElement>('.bill-head img')!;
    // The page goes on until the paper stands under the header, and what is longer than the screen goes on inside it.
    aside.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    inner.scrollTop = inner.scrollHeight;
    const paper = aside.getBoundingClientRect(), pressed = button.getBoundingClientRect(), within = inner.getBoundingClientRect(), flower = document.querySelector('.ask-button')?.getBoundingClientRect();
    const canvas = document.createElement('canvas').getContext('2d')!;
    canvas.fillStyle = getComputedStyle(aside, '::before').backgroundColor;
    canvas.fillRect(0, 0, 1, 1);
    return {
      head: aside.querySelector('.bill-head')!.textContent, logo: logo.complete && logo.naturalWidth > 0, light: Math.min(...canvas.getImageData(0, 0, 1, 1).data) > 200,
      // The whole paper with its cut foot, and the button in it.
      whole: paper.bottom <= innerHeight + 0.5 && paper.top >= document.querySelector('header')!.getBoundingClientRect().bottom, reach: pressed.top >= within.top && pressed.bottom <= within.bottom + 1 && pressed.bottom <= innerHeight,
      free: !flower || flower.right <= pressed.left || flower.left >= pressed.right || flower.top >= pressed.bottom, wider: document.documentElement.scrollWidth > innerWidth,
    };
  });
  const right = { head: 'Damascene Art', logo: true, light: true, whole: true, reach: true, free: true, wider: false };
  for (const [language, theme] of [['ar', 'dark'], ['en', 'light']] as const) {
    await browser.setViewport({ width: 1440, height: 900 });
    await app.open('/faq');
    await saveLook(browser, language, theme);
    for (const [path, button] of [['/cart', bill(screen).getByRole('link', /^(إتمام الطلب|Check out)$/)], ['/checkout', bill(screen).getByRole('button', /^(تأكيد الطلب|Confirm order)$/)]] as const) {
      await app.open(path);
      await expect(button).toBeVisible({ timeout: 10_000 });
      await expect(bill(screen)).toContainText(/(المجموع|Total)\s*\$42/);
      for (const height of [900, 640]) {
        await browser.setViewport({ width: 1280, height });
        await expect.poll(read, { message: `${path} ${language} ${theme} at ${height}px` }).toEqual(right);
      }
      // On a phone the page itself scrolls, and the assistant's jasmine leaves the button free wherever it stands.
      await browser.setViewport({ width: 390, height: 844 });
      await browser.evaluate(() => { document.querySelector('main aside.bill .solid')!.scrollIntoView({ block: 'end', behavior: 'instant' }); return null; });
      await expect.poll(async () => { const { free, wider, light } = await read(); return { free, wider, light }; }, { message: `${path} ${language} on a phone` }).toEqual({ free: true, wider: false, light: true });
    }
  }
});

test('a coupon shows the price before it and the discount at checkout', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42({ discount: 4.2, total: 37.8 }) }));
  await app.open('/checkout');
  await expect(bill(screen)).toContainText(/منتج واحد\s*\$42(?![\d.])\s*الخصم\s*−\$4\.20\s*المجموع\s*\$37\.80/, { timeout: 10_000 });
});

test('the checkout loads its addresses and its products again when one of them fails', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const down = new Set([SUMMARY, ADDRESSES]);
  await browser.route(SUMMARY, (route) => route.fulfill(down.has(SUMMARY) ? { status: 500, json: {} } : { status: 200, json: cartOf42() }));
  await browser.route(ADDRESSES, (route) => (down.has(ADDRESSES) ? route.fulfill({ status: 500, json: {} }) : route.fallback()));
  await app.open('/checkout');
  await expect.soft(trouble(screen, 'تعذّر تحميل منتجات طلبك')).toBeVisible({ timeout: 10_000 });
  await expect.soft(confirmButton(screen)).toHaveCount(0);
  down.delete(SUMMARY);
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect.soft(trouble(screen, 'تعذّر تحميل العناوين')).toBeVisible({ timeout: 10_000 });
  await expect.soft(confirmButton(screen)).toHaveCount(0);
  down.delete(ADDRESSES);
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(goesTo(screen)).toContainText(SEEDED_ADDRESS, { timeout: 10_000 });
  await expect.soft(bill(screen)).toContainText(/المجموع\s*\$42(?![\d.])/);
  await expect.soft(main.getByRole('alert')).toHaveCount(0);
  await expect.soft(confirmButton(screen)).toBeEnabled();
});

test('nothing is ordered to a new address before it is saved, and the page says why', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const reason = 'احفظ العنوان أولاً لتأكيد الطلب';
  let orders = 0;
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.route(ADDRESSES, (route) => (route.request.method === 'POST' ? route.fulfill({ status: 201, json: { data: { address: savedAddress('Straight Street') } } }) : route.fallback()));
  await browser.route('**/api/customers/checkout', (route) => { orders += 1; return route.fulfill({ status: 500, json: {} }); });
  await app.open('/checkout');
  await expect(goesTo(screen)).toContainText(SEEDED_ADDRESS, { timeout: 10_000 });
  await change(screen, 'غيّر العنوان');
  await main.getByRole('radio', /عنوان آخر/).check();
  // Back from there leads to the last step, with an address that nobody has written.
  await browser.back();
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible();
  await expect.soft(bill(screen).getByText(reason, { exact: true })).toBeVisible();
  await confirmButton(screen).tap();
  await expect(stepTitle(screen, 'أين نوصل طلبك؟')).toBeVisible();
  await expect.poll(() => focusedField(browser)).toEqual(wrongField('city'));
  expect.soft(orders).toBe(0);

  await fillAddress(screen, { city: 'Damascus', street: 'Straight Street' });
  await main.getByRole('button', 'احفظ العنوان وتابع').tap();
  await expect(goesTo(screen)).toContainText('Straight Street، Damascus، سوريا', { timeout: 10_000 });
  await expect.soft(main.getByText(reason)).toHaveCount(0);
  await expect.soft(confirmButton(screen)).toBeEnabled();
});

test('a phone moves to the first field that needs a correction', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const expectFocus = (name: string) => expect.poll(() => focusedField(browser), { timeout: 5_000 }).toEqual(wrongField(name));
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/checkout');
  await expect(receivedBy(screen)).toContainText('Rama', { timeout: 10_000 });

  await change(screen, 'غيّر المستلم أو أضف ملاحظة');
  const next = main.getByRole('button', 'تابع إلى مراجعة الطلب');
  await expect(main.getByLabel('الاسم الأول')).toHaveValue('Rama');
  await main.getByLabel('اسم العائلة').fill('');
  await main.getByLabel('رقم الهاتف').fill('');
  await next.tap();
  await expectFocus('last_name');

  // The server refuses the phone number: its step opens again.
  await main.getByLabel('اسم العائلة').fill('Haddad');
  await main.getByLabel('رقم الهاتف').fill('12');
  await next.tap();
  await browser.route('**/api/customers/checkout', (route) => route.fulfill({ status: 422, json: { message: 'Validation failed.', errors: { phone: ['invalid'] } } }));
  await confirmButton(screen).tap();
  await expectFocus('phone');

  // The address form: an empty field, then one that the server refuses.
  await main.getByLabel('رقم الهاتف').fill('0999000402');
  await next.tap();
  await change(screen, 'غيّر العنوان');
  await main.getByRole('radio', /عنوان آخر/).check();
  await chooseCountry(screen, 'ألمانيا');
  const save = main.getByRole('button', 'احفظ العنوان وتابع');
  await main.getByLabel('الشارع والبناء').fill('Hauptstrasse 1');
  await save.tap();
  await expectFocus('city');
  await main.getByLabel('المدينة').fill('Berlin');
  await main.getByLabel('الرمز البريدي (اختياري)').fill('1'.repeat(256));
  await save.tap();
  await expectFocus('zip_code');
});

test('one long word stays inside the checkout and its confirmation, which empties the cart in the header', { session: 'customer' }, async ({ app, browser, screen }) => {
  const word = 'شارعطويلجدابدونفراغات'.repeat(3);
  const cart = cartOf42();
  cart.data.product_carts[0].product.name = word;
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cart }));
  await browser.route(ADDRESSES, (route) => route.fulfill({ status: 200, json: { data: { addresses: [savedAddress(word)] } } }));
  await browser.route('**/api/customers/checkout', (route) => route.fulfill({
    status: 201,
    json: { data: { order: {
      id: 9401, order_number: 'ORD-9401', status: 'new', is_domestic: true, items_count: 1, subtotal: 42, total_price: 42, discount: 0, payment_method: 'cash_on_delivery', placed_at: '2026-12-12T12:00:00Z',
      product_carts: cart.data.product_carts, shipping: { ...savedAddress(word), address: word }, customer: { email: `${'longaddress'.repeat(5)}@example.com` },
    } } },
  }));
  const wide = () => browser.evaluate(() => document.documentElement.scrollWidth);
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/checkout');
  await expect(goesTo(screen)).toContainText(word, { timeout: 10_000 });
  await expect.soft(line(screen, word)).toBeVisible();
  expect.soft(await wide()).toBe(390);
  await expect.soft(cartLink(screen, 1)).toBeVisible();
  // The order took the whole cart: the confirmation and the header say so without waiting for the server's new count.
  const counted = Promise.withResolvers<void>();
  await browser.unroute(SUMMARY);
  await browser.route(SUMMARY, async (route) => { await counted.promise; await route.fulfill({ status: 500, json: {} }); });
  await confirmButton(screen).tap();
  await expect(orderPlaced(screen)).toBeVisible({ timeout: 10_000 });
  await expect.soft(cartLink(screen, 0)).toBeVisible();
  counted.resolve();
  await expect.soft(mainOf(screen).getByRole('definition').filter({ hasText: word })).toHaveCount(2);
  await expect.soft(mainOf(screen).getByText(/longaddress@example\.com/)).toBeVisible();
  expect.soft(await wide()).toBe(390);
});

test('the cart and the checkout are headed by their own title, with their parts one level under it', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  const headings = () => browser.evaluate(() => [...document.querySelectorAll('main :is(h1, h2, h3, h4)')].map((item) => `${item.tagName} ${item.textContent?.trim()}`));
  await app.open('/cart');
  await expect(mainOf(screen).getByRole('listitem').filter({ hasText: PRODUCT })).toBeVisible({ timeout: 10_000 });
  expect.soft(await headings()).toEqual(['H1 سلتك', 'H2 تحتاج مساعدة؟']);
  await app.open('/checkout');
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  expect.soft(await headings()).toEqual(['H1 إتمام الطلب', 'H2 راجع طلبك وأكّده', 'H2 تحتاج مساعدة؟']);
});

test('the keyboard keeps its place while the address and the order are sent', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const save = main.getByRole('button', 'احفظ العنوان وتابع');
  await browser.route(SUMMARY, (route) => route.fulfill({ status: 200, json: cartOf42() }));
  await browser.route(ADDRESSES, (route) => route.fulfill(route.request.method === 'POST'
    ? { status: 201, json: { data: { address: savedAddress('Straight Street') } } }
    : { status: 200, json: { data: { addresses: [] } } }));
  await app.open('/checkout');
  await expect(save).toBeVisible({ timeout: 10_000 });
  await fillAddress(screen, { city: 'Damascus', street: 'Straight Street' });
  await save.focus();
  await browser.keyboard.press('Enter');
  // The form is gone, so the focus moves to the beginning of the step that opens.
  await expect.soft(stepTitle(screen, 'راجع طلبك وأكّده')).toBeFocused({ timeout: 10_000 });

  const held = Promise.withResolvers<void>();
  let orders = 0;
  await browser.route('**/api/customers/checkout', async (route) => {
    orders += 1;
    await held.promise;
    return route.fulfill({ status: 500, json: {} });
  });
  await confirmButton(screen).focus();
  await browser.keyboard.press('Enter');
  await browser.keyboard.press('Enter');
  await expect.poll(() => orders).toBe(1);
  await expect.poll(() => focusedText(browser)).toBe('جارٍ تأكيد الطلب…');
  held.resolve();
  await expect.soft(trouble(screen, SERVER_ERROR)).toBeVisible({ timeout: 10_000 });
  await expect.soft(confirmButton(screen)).toBeFocused();
  await expect.soft(confirmButton(screen)).toBeEnabled();
  expect.soft(orders).toBe(1);
});
