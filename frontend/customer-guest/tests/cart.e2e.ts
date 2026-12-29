import { test, type Browser } from '@e2e-dev/web';
import { expect } from 'e2e';
import type { Screen } from 'e2e';
import { signInAs } from './support/account.ts';
import { openCartDatabase } from './support/cart-database.ts';
import { confirmButton, orderPlaced, stepTitle } from './support/checkout.ts';
import { addProductToCart, customerRequest, emptyCart } from './support/customer-api.ts';
import { accountButton, cartLink, goTo, openMenu, readIn } from './support/header.ts';
import { problemsAtBothSizes, saveLook } from './support/looks.ts';
import { expectLimitHint, expectNoLimitHint } from './support/order-limit-hint.ts';
import { focusedText } from './support/orders.ts';
import { priceChangeTest } from './support/price-change-fixture.ts';
import { toast, toasts, trouble } from './support/toast.ts';

// Seeded by backend/database/seeders/CatalogSeeder.php. The seeded customer
// starts with no in-progress cart, so after one add the cart holds one item.
const PRODUCT = 'Wooden Box';
const ADD = '**/api/customers/product-carts';
const SERVER_ERROR = 'حدث خطأ في الخادم، أعد المحاولة بعد قليل.';
const NOT_ENOUGH = 'الكمية المطلوبة غير متوفرة حالياً. خفّض الكمية أو تواصل معنا';
const DIGIT = /\p{Number}/u;

const mainOf = (screen: Screen) => screen.getByRole('main');
/** The row of a product in the cart, by its whole name: the note of a sold-out one has the words of a deleted one. */
const row = (screen: Screen, name = PRODUCT) => mainOf(screen).getByRole('listitem').filter({ has: screen.getByText(name, { exact: true }) });
/** What the cart costs, with the coupon and the way to the checkout. */
const bill = (screen: Screen) => mainOf(screen).getByRole('complementary', /^(الحساب|The bill)$/);
/** The quantity with its two buttons: on a product's page, and in each row of the cart. */
const quantity = (screen: Screen) => mainOf(screen).getByRole('group', /^(الكمية$|كمية |Quantity)/);
const more = (screen: Screen) => quantity(screen).getByRole('button', /^(أكثر|More)$/);
const fewer = (screen: Screen) => quantity(screen).getByRole('button', /^(أقل|Fewer)$/);
/** What stands under the button once the product is in the cart. */
const inCart = (screen: Screen) => mainOf(screen).getByText(/^(صار في سلتك|It is in your cart)\./);
const addButton = (screen: Screen) => mainOf(screen).getByRole('button', /^(أضف إلى السلة|Add to cart)$/);
const remove = (screen: Screen, name = PRODUCT) => mainOf(screen).getByRole('button', new RegExp(`^(أزل|Remove) ${name}$`));
const toCheckout = (screen: Screen) => bill(screen).getByRole('link', /^(إتمام الطلب|Check out)$/);
const productLink = (screen: Screen) => mainOf(screen).getByRole('link', new RegExp(PRODUCT)).first();
const layout = (browser: Browser) => browser.evaluate(() => ({ dir: getComputedStyle(document.documentElement).direction, wider: document.documentElement.scrollWidth > window.innerWidth }));

test('a product added after the session ended is in the cart after signing in again', async ({ app, browser, screen }) => {
  await app.open('/login');
  await signInAs(screen, 'customer');
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  await expect(browser).toHaveURL('/account'); // the header knows the customer a moment earlier
  await goTo(screen, 'المتجر');
  await productLink(screen).tap();
  await expect(mainOf(screen).getByRole('heading', PRODUCT, { level: 1 })).toBeVisible({ timeout: 10_000 });
  // The page's own reads have to be over: a late one would notice the ended session before the button does.
  await browser.goto(await browser.url(), { waitUntil: 'networkidle' });
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  // End the session on the server while the product tab still shows the customer.
  await customerRequest(browser, '/api/customers/logout', 'POST');
  await customerRequest(browser, '/sanctum/customers/csrf-cookie');
  const [response] = await Promise.all([browser.waitForResponse(ADD), addButton(screen).tap()]);
  expect(response.status).toBe(401);
  await expect(browser).toHaveURL('/login');
  await signInAs(screen, 'customer');
  await expect(browser).toHaveURL('/cart', { timeout: 10_000 });
  await expect(row(screen)).toHaveCount(1, { timeout: 10_000 });
  await emptyCart(browser);
});

// The checkout seed gives this product one contributing branch. Change its
// balance while the page is open, then restore it for the other checkout flows.
test('a drop from five to two refuses four without revealing stock or changing the policy limit', { session: 'customer', timeout: 120_000 }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  const name = 'Limited Quantity Bowl';
  const db = openCartDatabase();
  const bowl = db.prepare('SELECT id FROM products WHERE name = ?').get(name)!;
  const balance = db.prepare('SELECT id, quantity FROM store_stock_balances WHERE product_id = ? AND quantity > 0').get(bowl.id)!;
  const stock = db.prepare('UPDATE store_stock_balances SET quantity = ? WHERE id = ?');
  /** Said where the customer pressed, in words that name no number, with the way to the store, and not in a toast. */
  const expectNotEnough = async () => {
    const notice = main.getByText(NOT_ENOUGH, { exact: true });
    await expect(notice).toBeVisible({ timeout: 10_000 });
    await expect.soft(notice.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', `/contact?product=${bowl.id}`);
    await expect.soft(toasts(screen)).toHaveCount(0);
    await expectNoLimitHint(main);
  };
  try {
    stock.run(5, balance.id);
    const [details] = await Promise.all([browser.waitForResponse('**/api/customers/products/details'), app.open(`/products/${bowl.id}`)]);
    const product = (await details.json()).data.product;
    expect.soft(product).not.toHaveProperty('amount');
    expect.soft(product.in_stock).toBe(true);
    const limit = product.max_quantity;
    const reference = db.prepare('SELECT id FROM products WHERE name = ?').get(PRODUCT)!;
    const other = await customerRequest(browser, '/api/customers/products/details', 'POST', { product_id: reference.id });
    expect.soft(limit).toBe(other.body.data.product.max_quantity);
    await expect(more(screen)).toBeEnabled({ timeout: 10_000 });
    stock.run(2, balance.id);
    for (let i = 1; i < 4; i++) await more(screen).tap();
    const [refusal] = await Promise.all([browser.waitForResponse(ADD), addButton(screen).tap()]);
    expect(refusal.status).toBe(409);
    expect.soft(await refusal.json()).toEqual({ code: 'insufficient_stock', message: 'The requested quantity exceeds available stock.' });
    await expectNotEnough();
    await expect.soft(more(screen)).toBeEnabled();
    await expect.soft(quantity(screen)).toContainText('4');
    for (let i = 4; i < limit; i++) await more(screen).tap();
    await expect.soft(more(screen)).toBeDisabled();
    await expectLimitHint(main, `تحتاج أكثر من ${limit}؟ تواصل معنا`);
    await addButton(screen).tap();
    await expectNotEnough();
    expect((await customerRequest(browser, '/api/customers/cart-summary')).body.data.count).toBe(0);

    // The same in the cart.
    await addProductToCart(browser, name);
    await app.open('/cart');
    await expect(more(screen)).toBeEnabled({ timeout: 10_000 });
    await Promise.all([browser.waitForResponse('**/product-carts/plus-one'), more(screen).tap()]);
    await expect.soft(quantity(screen)).toContainText('2');
    const [increment] = await Promise.all([browser.waitForResponse('**/product-carts/plus-one'), more(screen).tap()]);
    expect(increment.status).toBe(409);
    await expectNotEnough();
    await expect.soft(more(screen)).toBeEnabled();
    await readIn(screen, 'en');
    const english = main.getByText('The requested quantity is unavailable. Reduce it or contact us', { exact: true });
    await expect.soft(english.getByRole('link', 'contact us')).toHaveAttribute('href', `/contact?product=${bowl.id}`);
    await readIn(screen, 'ar');

    // A saved line can still be reduced after the last unit becomes the new maximum.
    stock.run(1, balance.id);
    await browser.reload();
    await expect.soft(row(screen, name)).toContainText('الحد الأقصى لهذا المنتج في الطلب الواحد هو \u20681\u2069.', { timeout: 10_000 });
    await expect.soft(more(screen)).toBeDisabled();
    const held = Promise.withResolvers<void>();
    await browser.route('**/product-carts/minus-one', async (route) => { await held.promise; await route.fallback(); });
    try {
      await fewer(screen).tap();
      // Another decrement at one would delete the saved line.
      await expect.soft(fewer(screen)).toBeDisabled();
    } finally {
      held.resolve();
    }
    await expect(quantity(screen)).toHaveCount(0, { timeout: 10_000 });
    await expectLimitHint(main, 'تحتاج أكثر من واحد؟ تواصل معنا');

    // At exactly the available quantity the browser still only knows policy.
    stock.run(5, balance.id);
    await browser.reload();
    await expect(more(screen)).toBeEnabled({ timeout: 10_000 });
    stock.run(2, balance.id);
    const [accepted] = await Promise.all([browser.waitForResponse('**/product-carts/plus-one'), more(screen).tap()]);
    expect(accepted.status).toBe(200);
    const body = await accepted.json();
    expect.soft(body.data.product_cart.product.max_quantity).toBe(limit);
    expect.soft(JSON.stringify(body)).not.toMatch(/"(amount|available_quantity)":/);
    await expect.soft(quantity(screen)).toContainText('2');
    await expect.soft(more(screen)).toBeEnabled();
  } finally {
    stock.run(balance.quantity, balance.id);
    db.close();
    await emptyCart(browser);
  }
});

test('a product limit of one also removes the cart stepper when stock is plentiful', { session: 'customer' }, async ({ app, browser, screen }) => {
  const db = openCartDatabase();
  const limit = db.prepare("UPDATE products SET max_quantity_per_order = ? WHERE name = 'Wall Hanging'");
  await app.open('/');
  try {
    await saveLook(browser, 'en', 'light');
    await addProductToCart(browser, 'Wall Hanging');
    limit.run(1);
    await app.open('/cart');
    await expect(row(screen, 'Wall Hanging')).toBeVisible({ timeout: 10_000 });
    await expectLimitHint(mainOf(screen), 'Need more than one? Contact us');
    await expect(quantity(screen)).toHaveCount(0);
    limit.run(3);
    await browser.reload();
    for (const count of ['2', '3']) {
      await more(screen).tap({ timeout: 10_000 });
      await expect.soft(quantity(screen)).toContainText(count);
    }
    await expect(more(screen)).toBeDisabled();
    await expectLimitHint(mainOf(screen), 'Need more than 3? Contact us');
  } finally {
    limit.run(3);
    db.close();
    await emptyCart(browser);
  }
});

test('one pending cart request adds the selected maximum once and resets immediately on success', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await emptyCart(browser);
  await saveLook(browser, 'en', 'dark');
  await app.open('/shop');
  const [details] = await Promise.all([browser.waitForResponse('**/api/customers/products/details'), productLink(screen).tap()]);
  const { id, max_quantity: count } = (await details.json()).data.product;
  for (let i = 1; i < count; i++) await more(screen).tap();
  await expect.soft(more(screen)).toBeDisabled();
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  const posts: unknown[] = [];
  const held = Promise.withResolvers<void>();
  await browser.route(ADD, async (route) => {
    posts.push(JSON.parse(route.request.postData ?? 'null'));
    await held.promise;
    await route.fallback();
  });
  try {
    await expect(addButton(screen)).toBeEnabled();
    await browser.evaluate(() => {
      const button = [...document.querySelectorAll<HTMLButtonElement>('main button')].find((item) => item.textContent?.trim() === 'Add to cart')!;
      for (let i = 0; i < 2; i++) button.click();
    });
    await expect.soft(main.getByRole('button', 'Adding…')).toBeDisabled();
    await expect.poll(() => posts.length).toBe(1);
  } finally {
    held.resolve();
  }
  await expect(inCart(screen)).toBeVisible({ timeout: 10_000 });
  await expectNoLimitHint(main);
  expect(posts).toEqual([{ product_id: id, count }]);
  await expect.soft(fewer(screen)).toBeDisabled();
  await expect.soft(cartLink(screen, count)).toBeVisible();
  // Existing cart contents also count toward the cap. A refusal clears the previous success.
  await addButton(screen).tap();
  const refusal = main.getByText(`The most in one order is ${count}, and your cart has ${count}. Contact us`, { exact: true });
  await expect.soft(refusal).toBeVisible({ timeout: 10_000 });
  await expect.soft(refusal.getByRole('link', 'Contact us')).toHaveAttribute('href', `/contact?product=${id}`);
  await expect.soft(inCart(screen)).toHaveCount(0);
  await more(screen).tap();
  await expect.soft(refusal).toHaveCount(0);
  const summary = await customerRequest(browser, '/api/customers/cart-summary');
  expect(summary.body.data).toMatchObject({ items_count: count, products_count: 1, subtotal: 42 * count });
  expect(summary.body.data.product_carts).toHaveLength(1);
  expect(summary.body.data.product_carts[0]).toMatchObject({ product_id: id, count });
  await cartLink(screen).tap();
  await expect.soft(more(screen)).toBeDisabled({ timeout: 10_000 });
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  await toCheckout(screen).tap();
  await expect(main.getByRole('heading', 'Look over your order and confirm it')).toBeVisible({ timeout: 10_000 });
  await expectLimitHint(main, `Need more than ${count}? Contact us`);
  await emptyCart(browser);
});

// Every text of the three pages, this hint among them: its contrast, its language, and nothing wider than the screen.
test('order hints stay readable on product, cart and checkout in both themes', { session: 'customer', timeout: 180_000 }, async ({ app, browser, screen }) => {
  const problems: string[] = [];
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, 'Gift Basket');
    const line = (await customerRequest(browser, '/api/customers/cart-summary')).body.data.product_carts[0];
    for (const [language, theme, hint] of [['ar', 'light', 'تحتاج أكثر من واحد؟ تواصل معنا'], ['en', 'dark', 'Need more than one? Contact us']] as const) {
      for (const path of [`/products/${line.product_id}`, '/cart', '/checkout']) {
        await saveLook(browser, language, theme);
        await browser.setViewport({ width: 1280, height: 900 });
        await app.open(path);
        await expect(mainOf(screen).getByText(/أكثر من|more than/)).toBeVisible({ timeout: 10_000 });
        await expectLimitHint(mainOf(screen), hint);
        problems.push(...await problemsAtBothSizes(browser, path, language, theme, path));
      }
    }
  } finally {
    await saveLook(browser, 'ar', 'light');
    await emptyCart(browser);
  }
  expect(problems.join('\n')).toBe('');
});

test('the policy hint opens only the contact page without a reload', async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/shop');
  const [details] = await Promise.all([browser.waitForResponse('**/api/customers/products/details'), productLink(screen).tap()]);
  const { max_quantity: limit, id } = (await details.json()).data.product;
  await expect(more(screen)).toBeEnabled({ timeout: 10_000 });
  await expectNoLimitHint(main);
  for (let i = 1; i < limit; i++) await more(screen).tap();
  const link = await expectLimitHint(main, `تحتاج أكثر من ${limit}؟ تواصل معنا`);
  const documentStart = await browser.evaluate(() => performance.timeOrigin);
  await link.tap();
  await expect(browser).toHaveURL(`/contact?product=${id}`);
  await expect(main.getByRole('heading', 'تواصل معنا', { level: 1 })).toBeVisible({ timeout: 10_000 });
  expect(await browser.evaluate(() => performance.timeOrigin)).toBe(documentStart);
});

for (const language of ['ar', 'en'] as const) {
  test(`cart rejections in ${language} stay out of the success status`, { session: 'customer', timeout: 120_000 }, async ({ app, browser, screen }) => {
    const english = language === 'en', contact = english ? /^contact us$/i : 'تواصل معنا';
    const main = mainOf(screen);
    await app.open('/');
    await saveLook(browser, language, english ? 'dark' : 'light');
    await browser.setViewport(english ? { width: 1440, height: 900 } : { width: 390, height: 844 });
    await app.open('/shop');
    await productLink(screen).tap();
    await expect(more(screen)).toBeEnabled({ timeout: 10_000 });
    await expect(addButton(screen)).toBeEnabled();
    for (const [status, code, field, ar, en] of [
      [422, '', 'count', 'اختر كمية صالحة.', 'Choose a valid quantity.'],
      [422, 'cart_quantity_limit', 'count', 'أقصى كمية في الطلب الواحد 10، وفي سلتك منه 9.', 'The most in one order is 10, and your cart has 9.'],
      [422, '', 'product_id', 'لم يعد هذا المنتج متاحاً.', 'This product is no longer available.'],
      [0, '', '', 'تعذّر الاتصال بالخادم، تحقّق من الاتصال ثم أعد المحاولة.', 'Could not reach the server. Check the connection and try again.'],
      [503, '', '', SERVER_ERROR, 'Something went wrong on the server. Try again shortly.'],
      [409, 'insufficient_stock', '', 'الكمية المطلوبة غير متوفرة حالياً. خفّض الكمية أو', 'The requested quantity is unavailable. Reduce it or'],
      [404, 'product_unavailable', '', 'لم يعد هذا المنتج متاحاً.', 'This product is no longer available.'],
      [409, 'sold_out', '', 'غير متوفر حالياً', 'Not available right now'],
    ] as const) {
      const said = main.getByText(new RegExp((english ? en : ar).replaceAll('.', '\\.')));
      await browser.route(ADD, (route) => (status === 0 ? route.abort() : route.fulfill({
        status, json: { code, errors: field ? { [field]: ['internal validation'] } : {}, message: 'internal failure', max_quantity: 10, cart_count: 9 },
      })));
      await addButton(screen).tap();
      await expect.soft(said).toBeVisible({ timeout: 10_000 });
      if (code === 'sold_out') {
        // The page becomes the sold-out product's, and the pressed button's focus moves to the news.
        expect.soft(await focusedText(browser)).toBe(english ? en : ar);
        await expect.soft(main.getByRole('link', english ? 'Ask for it as a custom order' : 'اطلبه كطلب مخصص')).toBeVisible();
        await expect.soft(addButton(screen)).toHaveCount(0);
      } else if (code === 'cart_quantity_limit' || code === 'insufficient_stock') {
        await expect.soft(said.getByRole('link', contact)).toHaveAttribute('href', /^\/contact\?product=[1-9]\d*$/);
      }
      if (status === 409) await expect.soft(said).not.toContainText(DIGIT);
      await expect.soft(main.getByText(/صار في سلتك|It is in your cart|internal/)).toHaveCount(0);
      await expect.soft(toasts(screen)).toHaveCount(0);
      await browser.unroute(ADD);
      // The next choice takes the refusal away.
      if (field === 'count' && !code) { await more(screen).tap(); await expect.soft(said).toHaveCount(0); }
    }
  });
}

test('a product hidden while its page is open gives way to the 404 page after a refused add', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/shop');
  await productLink(screen).tap();
  await expect(more(screen)).toBeEnabled({ timeout: 10_000 });
  await browser.route(ADD, (route) => route.fulfill({ status: 404, json: { code: 'product_unavailable', message: 'internal failure' } }));
  await browser.route('**/api/customers/products/details', (route) => route.fulfill({ status: 404, json: { message: 'Product not found.' } }));
  await addButton(screen).tap();
  await expect.soft(mainOf(screen).getByRole('heading', 'لم نجد هذا المنتج', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect.soft(addButton(screen)).toHaveCount(0);
});

test('a customer adds a product, takes it out of the cart, and can put it back', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/');
  await expect(accountButton(screen, 'Rama')).toBeVisible({ timeout: 10_000 });
  await emptyCart(browser);
  await app.open('/shop');
  await expect.soft(cartLink(screen, 0)).toBeVisible();
  await productLink(screen).tap();
  await more(screen).tap({ timeout: 10_000 });
  await addButton(screen).tap();
  await expect.soft(cartLink(screen, 2)).toBeVisible({ timeout: 10_000 });
  await main.getByRole('link', 'افتح السلة').tap();
  await expect(main.getByRole('heading', 'سلتك')).toBeVisible();
  await expect(row(screen)).toHaveCount(1, { timeout: 10_000 });
  await expect.soft(bill(screen)).toContainText(/منتجان\s*\$84\s*المجموع\s*\$84/);
  expect.soft(await layout(browser)).toEqual({ dir: 'rtl', wider: false });
  await expect.soft(toCheckout(screen)).toHaveAttribute('href', '/checkout');

  // Nothing asks before, so the way back stands where the product was, and has the focus.
  await remove(screen).tap();
  await expect(main.getByText('سلتك فارغة.')).toBeVisible({ timeout: 10_000 });
  await expect.soft(main.getByRole('status')).toHaveText(`أُزيل من سلتك: ${PRODUCT}`);
  await expect.soft(cartLink(screen, 0)).toBeVisible();
  await expect.soft(bill(screen)).toHaveCount(0);
  const back = main.getByRole('button', 'أعده إلى السلة');
  await expect.soft(back).toBeFocused();
  await back.tap();
  await expect(quantity(screen)).toContainText('2', { timeout: 10_000 });
  await expect.soft(cartLink(screen, 2)).toBeVisible();
  await expect.soft(back).toHaveCount(0);
  await emptyCart(browser);
});

priceChangeTest('Arabic cart and price review fit on a phone', { session: 'customer', timeout: 120_000 }, async ({ app, browser, screen, changeProductPrice }) => {
  const main = mainOf(screen);
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await emptyCart(browser);
  await changeProductPrice(PRODUCT, 80);
  await (await openMenu(screen)).getByRole('link', 'المتجر', { exact: true }).tap();
  await productLink(screen).tap();
  await expect(main.getByText('$80', { exact: true }).first()).toBeVisible({ timeout: 10_000 });
  await addButton(screen).tap();
  await expect(inCart(screen)).toBeVisible({ timeout: 10_000 });
  await changeProductPrice(PRODUCT, 55);

  await cartLink(screen, 1).tap();
  await expect(row(screen)).toContainText('$55', { timeout: 10_000 });
  expect.soft(await layout(browser)).toEqual({ dir: 'rtl', wider: false });
  // The round button of the assistant floats over the page, and never over what is pressed here.
  expect.soft(await browser.evaluate(() => {
    const controls = [...document.querySelectorAll<HTMLElement>('main .line button, main aside :is(input, button, a)')].filter((control) => control.checkVisibility());
    const covered = controls.filter((control) => {
      control.scrollIntoView({ block: 'end', behavior: 'instant' });
      const { left, top, width, height } = control.getBoundingClientRect(), over = document.elementFromPoint(left + width / 2, top + height / 2);
      return !over || !(control.contains(over) || over.contains(control));
    });
    return { some: controls.length > 5, covered: covered.map((control) => control.ariaLabel ?? control.textContent) };
  })).toEqual({ some: true, covered: [] });

  await toCheckout(screen).tap();
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  const accept = main.getByRole('checkbox', 'أوافق على الأسعار المحدثة قبل تأكيد الطلب');
  await expect.soft(accept).not.toBeChecked();
  expect.soft(await layout(browser)).toEqual({ dir: 'rtl', wider: false });
  await accept.check();
  await confirmButton(screen).tap();
  await expect(orderPlaced(screen)).toBeVisible({ timeout: 10_000 });
  await expect.soft(cartLink(screen, 0)).toBeVisible();
});

// #243: a synthetic cart for what seeded data cannot show. The line's stored
// product price (80) differs from the current unit price the server quotes (60).
const CART_SUMMARY = '**/api/customers/cart-summary';
type CartLine = Record<string, unknown>;
const cartLine = (overrides: CartLine = {}): CartLine => ({
  id: 9101,
  cart_id: 9100,
  product_id: 1,
  count: 1,
  sum_price: 80,
  current_unit_price: 60,
  current_sum_price: 60,
  price_changed: true,
  in_stock: true,
  quantity_available: true,
  customer_visible: true,
  max_quantity: 5,
  allocations: [],
  product: { id: 1, name: PRODUCT, image: '/storage/wooden-box.jpg', price: 80, new_price: 80, old_price: 95 },
  ...overrides,
});
const cartSummary = (lines: CartLine[]) => {
  const subtotal = lines.reduce((sum, line) => sum + Number(line.current_sum_price), 0), items = lines.reduce((sum, line) => sum + Number(line.count), 0);
  return {
    data: {
      cart: { id: 9100, coupon_name: null, total_price_before_coupon: subtotal, total_price_after_coupon: subtotal, price_review_required: true },
      count: items,
      items_count: items,
      products_count: lines.length,
      subtotal,
      discount: 0,
      price_review_required: true,
      shipping_cost: 0,
      wrapping_cost: 0,
      total: subtotal,
      product_carts: lines,
    },
  };
};
/** One line with this many units, for what a fast server never shows (#179). */
const counted = (count: number) => cartSummary([cartLine({ count, sum_price: 60 * count, current_sum_price: 60 * count })]);
/** What the server answers to a change that leaves this many units. */
const changed = (count: number) => ({ data: { cart: { ...counted(count).data.cart, product_carts: counted(count).data.product_carts } } });

test('cart increments distinguish product refusals from a missing line', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  let maximum = 3;
  // An old cart can hold two lines of one product. The customer sees one.
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([
    cartLine({ max_quantity: maximum }), cartLine({ id: 9102, max_quantity: maximum }),
  ]) }));
  await app.open('/cart');
  await expect(row(screen)).toHaveCount(1, { timeout: 10_000 });
  await expect.soft(quantity(screen)).toContainText('2');
  const path = '**/api/customers/product-carts/plus-one';
  for (const [status, code, message] of [
    [409, 'sold_out', 'هذا المنتج غير متوفر حالياً. تواصل معنا'],
    [404, 'product_unavailable', 'لم يعد هذا المنتج متاحاً.'],
  ] as const) {
    await browser.route(path, (route) => route.fulfill({ status, json: { code, errors: { count: ['internal'] } } }));
    await more(screen).tap();
    const notice = row(screen).getByText(message, { exact: true });
    await expect.soft(notice).toBeVisible();
    if (status === 409) await expect.soft(notice.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', '/contact?product=1');
    await expect.soft(main.getByText(/لم يعد في سلتك|internal/)).toHaveCount(0);
    await expect(more(screen)).toBeEnabled();
    await browser.unroute(path);
  }
  // The policy changed while two rows of the same product were already in the cart.
  await browser.route(path, (route) => {
    maximum = 2;
    return route.fulfill({ status: 422, json: { code: 'cart_quantity_limit', max_quantity: maximum, cart_count: 2 } });
  });
  await more(screen).tap();
  await expectLimitHint(row(screen), 'تحتاج أكثر من 2؟ تواصل معنا');
  await expect.soft(more(screen)).toBeDisabled();
  await expect.soft(quantity(screen)).toContainText('2');
  await browser.reload();
  await expect(more(screen)).toBeDisabled({ timeout: 10_000 });
  await expectLimitHint(row(screen), 'تحتاج أكثر من 2؟ تواصل معنا');
});

test('a cart line shows the current unit price, as the bill does, and its name in the language of the page', { session: 'customer' }, async ({ app, browser, screen }) => {
  const line = cartLine({ count: 2, sum_price: 160, current_sum_price: 120 });
  const product = { ...(line.product as object), name: 'صندوق خشبي', english_name: PRODUCT };
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([{ ...line, product }]) }));
  const main = mainOf(screen);

  await app.open('/cart');
  await expect.soft(row(screen, 'صندوق خشبي')).toContainText(/\$60 للواحد[\s\S]*\$120/, { timeout: 10_000 });
  await expect.soft(bill(screen)).toContainText(/المجموع\s*\$120/);
  await expect.soft(main).not.toContainText(/\$(80|160)/);
  await expect.soft(main.getByRole('link', 'صندوق خشبي', { exact: true })).toHaveAttribute('href', '/products/1');
  await readIn(screen, 'en');
  await expect.soft(main.getByRole('link', PRODUCT, { exact: true })).toBeVisible();
  await expect.soft(row(screen)).toContainText('$60 each');
  await expect.soft(main).not.toContainText('صندوق خشبي');
});

test('a sold-out line shows no price in the cart or at checkout, and the order waits for its removal', { session: 'customer' }, async ({ app, browser, screen }) => {
  const soldOut = cartLine({
    id: 9103, product_id: 78, current_unit_price: 35, current_sum_price: 35, in_stock: false, quantity_available: false, customer_visible: true,
    product: { id: 78, name: 'إبريق نحاسي', english_name: 'Copper Teapot', image: null, price: 35 },
  });
  // The server leaves the sold-out line out of the totals (CartPriceRecalculationTest).
  const summary = cartSummary([cartLine()]);
  // The same product twice, and one whose product was deleted.
  summary.data.product_carts.push(soldOut, { ...soldOut, id: 9104 }, { ...soldOut, id: 9105, product_id: null, product: null, customer_visible: false });
  summary.data.price_review_required = false;
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: summary }));
  let orders = 0;
  await browser.route('**/api/customers/checkout', (route) => { orders += 1; return route.fulfill({ status: 500, json: {} }); });
  const main = mainOf(screen);

  await app.open('/cart');
  await expect.soft(main.getByText(/^هذا المنتج غير متوفر حالياً\. احذفه من السلة لتأكيد الطلب\./)).toHaveCount(2, { timeout: 10_000 });
  await expect.soft(row(screen, 'إبريق نحاسي')).toHaveCount(1);
  await expect.soft(row(screen, 'إبريق نحاسي').getByRole('link', 'تواصل معنا')).toHaveAttribute('href', '/contact?product=78');
  await expect.soft(row(screen, 'منتج غير متوفر')).toHaveCount(1);
  await expect.soft(main).not.toContainText(/\$(35|70)/);
  await expect.soft(bill(screen)).toContainText(/المجموع\s*\$60/);

  await toCheckout(screen).tap();
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  const ordered = main.getByRole('listitem').getByRole('listitem');
  await expect.soft(ordered.filter({ hasText: 'إبريق نحاسي' })).toContainText(/غير متوفر حالياً\s*الكمية 2/);
  await expect.soft(ordered.filter({ has: screen.getByText('منتج غير متوفر', { exact: true }) })).toHaveCount(1);
  await expect.soft(main).not.toContainText(/\$(35|70)/);
  await confirmButton(screen).tap();
  // The refusal names each product once and says to remove it, not to lower its quantity. The deleted
  // product cannot be made, so the custom order asks for the teapot alone, in both lines' quantity.
  const refusal = trouble(screen, /منتجات غير متوفرة حالياً|Products currently unavailable/);
  await expect.soft(refusal.getByRole('listitem')).toHaveText(['إبريق نحاسي', 'منتج غير متوفر']);
  await expect.soft(refusal.getByRole('paragraph')).toHaveText([
    'منتجات غير متوفرة حالياً',
    'لإتمام طلبك، أزلها من السلة.',
    'اطلبها على حدة لنصنعها لك، وقد يستغرق ذلك شهراً.',
    'تريد منتجاتك كلها معاً؟ تواصل معنا.',
  ]);
  await expect.soft(refusal.getByRole('link', 'اطلبها على حدة')).toHaveAttribute('href', '/custom-order?product=78&quantity=2');
  await expect.soft(refusal.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', '/contact');
  await expect.soft(refusal.getByRole('link', 'العودة للسلة')).toHaveAttribute('href', '/cart');
  await expect.soft(refusal).not.toContainText('الكمية');
  expect.soft(orders).toBe(0);
  await readIn(screen, 'en');
  await expect.soft(refusal.getByRole('paragraph')).toHaveText([
    'Products currently unavailable',
    'Remove them from your cart to complete your order.',
    "Order them separately and we'll make them for you. This can take up to a month.",
    'Want everything together? Contact us.',
  ]);
  await expect.soft(refusal.getByRole('link', 'Order them separately')).toHaveAttribute('href', '/custom-order?product=78&quantity=2');
  await expect.soft(refusal.getByRole('link', 'Contact us')).toHaveAttribute('href', '/contact');
});

test('a cart line whose product is gone still renders, and can be taken out', { session: 'customer' }, async ({ app, browser, screen }) => {
  // The server sends product: null for a line whose product was deleted.
  const goneLine = cartLine({ id: 9102, product_id: null, product: null, sum_price: 50, current_unit_price: 50, current_sum_price: 50, in_stock: false, quantity_available: false, customer_visible: false });
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: { data: { ...cartSummary([cartLine()]).data, product_carts: [cartLine(), goneLine] } } }));
  const deleted: unknown[] = [];
  await browser.route('**/api/customers/product-carts/delete', (route) => { deleted.push(JSON.parse(route.request.postData!)); return route.fulfill({ status: 200, json: changed(1) }); });
  const main = mainOf(screen), gone = row(screen, 'منتج غير متوفر');

  await app.open('/cart');
  await expect.soft(gone).toHaveCount(1, { timeout: 10_000 });
  await expect.soft(row(screen)).toHaveCount(1);
  await expect.soft(main).not.toContainText('$50');

  // Nobody can make a deleted product, so checkout only asks to remove it.
  await toCheckout(screen).tap();
  await main.getByRole('checkbox', 'أوافق على الأسعار المحدثة قبل تأكيد الطلب').check({ timeout: 10_000 });
  await confirmButton(screen).tap();
  const refusal = trouble(screen, 'منتجات غير متوفرة حالياً');
  await expect.soft(refusal.getByRole('paragraph')).toHaveText(['منتجات غير متوفرة حالياً', 'لإتمام طلبك، أزله من السلة.', 'تريد منتجاتك كلها معاً؟ تواصل معنا.']);
  await expect.soft(refusal.getByRole('link')).toHaveText(['تواصل معنا', 'العودة للسلة']);

  await refusal.getByRole('link', 'العودة للسلة').tap();
  await remove(screen, 'منتج غير متوفر').tap();
  await expect.soft(gone.getByText(/احذفه من السلة/)).toHaveCount(0, { timeout: 10_000 });
  expect.soft(deleted).toEqual([{ product_cart_id: 9102 }]);
  // The store has nothing to put back.
  await expect.soft(main.getByRole('button', 'أعده إلى السلة')).toHaveCount(0);
  await expect.soft(row(screen)).toHaveCount(1);
});

test('cart images resolve their path as the catalogue does', { session: 'customer' }, async ({ app, browser, screen }) => {
  // A backend URL for the image; photo() serves /storage through the app's own origin.
  const line = cartLine({ product: { id: 1, name: PRODUCT, image: 'http://backend.invalid/storage/wooden-box.jpg', price: 80, new_price: 80, old_price: 95 } });
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: cartSummary([line]) }));
  await app.open('/cart');
  await expect(row(screen)).toHaveCount(1, { timeout: 10_000 });
  const image = () => browser.evaluate(() => { const picture = document.querySelector<HTMLImageElement>('main .line img'); return { from: picture?.getAttribute('src'), loaded: (picture?.naturalWidth ?? 0) > 0 }; });
  await expect.poll(image, { message: 'the cart image never loaded' }).toEqual({ from: '/storage/wooden-box.jpg', loaded: true });
});

test('cart failures show Arabic copy, never the server English', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT);
  try {
    await app.open('/cart');
    await expect(row(screen)).toHaveCount(1, { timeout: 10_000 });

    // A code this customer does not have: the server answers 404 «Coupon not found for your account.»
    const unknown = main.getByText('الكوبون غير صالح أو غير متاح لحسابك.');
    const code = main.getByLabel('كوبون الخصم'), apply = main.getByRole('button', 'تطبيق');
    // The field and the button stay level and equally high, also when an error stands under the field (the owner, 29 Dec 2026).
    const level = () => browser.evaluate(() => ['.coupon input', '.coupon form > button'].map((css) => { const { top, height } = document.querySelector(css)!.getBoundingClientRect(); return { top: Math.round(top + scrollY), height }; }));
    const [field, button] = await level();
    expect.soft([field.height, button.height]).toEqual([44, 44]);
    expect.soft(button.top).toBe(field.top);
    await apply.tap();
    await expect.soft(main.getByText('أدخل رمز الكوبون')).toBeVisible();
    expect.soft(await level()).toEqual([field, field]);
    await code.fill('NOPE243');
    await apply.tap();
    await expect.soft(unknown).toBeVisible({ timeout: 10_000 });
    await expect.soft(code).toHaveAttribute('aria-invalid', 'true');
    await expect.soft(main).not.toContainText('Coupon not found');

    // An unknown code is about the field, so it is said under it; a server failure is said under the button.
    await browser.route('**/api/customers/carts/apply-coupon', (route) => route.fulfill({ status: 500, json: { message: 'Unable to apply coupon right now.' } }));
    await apply.tap();
    await expect.soft(trouble(screen, SERVER_ERROR)).toBeVisible({ timeout: 10_000 });
    await expect.soft(unknown).toHaveCount(0);
    await expect.soft(main).not.toContainText('Unable to apply');

    // The line disappeared meanwhile (another tab removed it).
    const gone = row(screen).getByText('هذا المنتج لم يعد في سلتك، حدّث الصفحة.');
    const goneLine = { message: 'Product cart row not found for your in progress cart.' };
    await browser.route('**/api/customers/product-carts/plus-one', (route) => route.fulfill({ status: 404, json: goneLine }));
    await browser.route('**/api/customers/product-carts/delete', (route) => route.fulfill({ status: 404, json: goneLine }));
    for (const press of [more(screen), remove(screen)]) {
      const answered = browser.waitForResponse(/product-carts\/(plus-one|delete)$/);
      await press.tap();
      await answered;
      await expect.soft(gone).toBeVisible({ timeout: 10_000 });
    }
    await expect.soft(row(screen)).toHaveCount(1);
    await expect.soft(main).not.toContainText('Product cart row not found');
    await readIn(screen, 'en');
    await expect.soft(main.getByText('This product is no longer in your cart. Refresh the page.')).toBeVisible();
    await expect.soft(trouble(screen, 'Something went wrong on the server. Try again shortly.')).toBeVisible();
    await readIn(screen, 'ar');

    // A cart that fails to load says so with «إعادة المحاولة».
    await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 500, json: { message: 'Unable to retrieve cart right now.' } }));
    await app.open('/cart');
    await expect.soft(trouble(screen, `تعذّر تحميل السلة. ${SERVER_ERROR}`)).toBeVisible({ timeout: 10_000 });
    await expect.soft(main).not.toContainText('Unable to retrieve');
    await readIn(screen, 'en');
    const card = trouble(screen, 'Could not load your cart. Something went wrong on the server. Try again shortly.');
    await expect.soft(card).toBeVisible();
    await browser.unroute(CART_SUMMARY);
    await card.getByRole('button', 'Try again').tap();
    await expect.soft(row(screen)).toHaveCount(1, { timeout: 10_000 });
    await expect.soft(card).toHaveCount(0);
  } finally {
    await browser.unrouteAll();
    await emptyCart(browser);
  }
});

test('an applied coupon stays shown and can be removed', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await app.open('/');
  await emptyCart(browser);
  await addProductToCart(browser, PRODUCT);
  try {
    await app.open('/cart');
    // backend/database/seeders/CouponSeeder.php: 10% off for every customer.
    await main.getByLabel('كوبون الخصم').fill('WELCOME10', { timeout: 10_000 });
    await main.getByRole('button', 'تطبيق').tap();
    await expect.soft(toast(screen, 'تم تطبيق الكوبون')).toBeVisible({ timeout: 10_000 });
    const applied = main.getByText(/الكوبون المطبّق: WELCOME10/), discount = main.getByRole('term').filter({ hasText: 'الخصم' }), off = main.getByRole('button', 'أزل الكوبون WELCOME10');
    await expect.soft(applied).toBeVisible();
    await expect.soft(bill(screen)).toContainText(/منتج واحد\s*\$42(?![\d.])\s*الخصم\s*−\$4\.20\s*المجموع\s*\$37\.80/);

    // It comes from the server's cart, so it is still there when the cart opens again.
    await app.open('/cart');
    await expect(applied).toBeVisible({ timeout: 10_000 });

    // A failed removal is said under it, and the code stays applied.
    await browser.route('**/api/customers/carts/remove-coupon', (route) => route.fulfill({ status: 500, json: { message: 'Unable to remove coupon right now.' } }));
    await off.tap();
    await expect.soft(trouble(screen, SERVER_ERROR)).toBeVisible({ timeout: 10_000 });
    await expect.soft(applied).toBeVisible();
    await expect.soft(discount).toHaveCount(1);
    await browser.unroute('**/api/customers/carts/remove-coupon');

    await off.tap();
    await expect(applied).toHaveCount(0, { timeout: 10_000 });
    await expect.soft(trouble(screen, SERVER_ERROR)).toHaveCount(0);
    await expect.soft(discount).toHaveCount(0);
    await expect.soft(main.getByLabel('كوبون الخصم')).toBeFocused();
    const summary = await customerRequest(browser, '/api/customers/cart-summary');
    expect(summary.body?.data?.cart?.coupon_name ?? null).toBeNull();
    expect(Number(summary.body?.data?.discount)).toBe(0);
  } finally {
    await emptyCart(browser);
  }
});

test('a quantity press waits for its answer before the next one', { session: 'customer' }, async ({ app, browser, screen }) => {
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: counted(2) }));
  const sent: string[] = [];
  let answer = Promise.withResolvers<{ status: number; json: unknown }>();
  await browser.route(/\/api\/customers\/product-carts\/(plus|minus)-one$/, async (route) => {
    sent.push(route.request.url.split('/').at(-1)!);
    return route.fulfill(await answer.promise);
  });
  const field = () => browser.evaluate(() => {
    const [minus, add] = ['أقل', 'أكثر'].map((label) => document.querySelector<HTMLButtonElement>(`main .stepper button[aria-label="${label}"]`)!);
    return {
      busy: add.closest('li')!.getAttribute('aria-busy'), waits: [minus, add].map((button) => button.getAttribute('aria-disabled')),
      count: minus.nextElementSibling!.textContent, focused: document.activeElement === add,
    };
  });
  await app.open('/cart');
  await expect(more(screen)).toBeVisible({ timeout: 10_000 });
  await more(screen).focus();
  // Two presses in the same moment, then one more on each button while the first is being saved.
  await browser.evaluate(() => {
    const add = document.querySelector<HTMLButtonElement>('main .stepper button[aria-label="أكثر"]')!;
    add.click();
    add.click();
  });
  await expect.poll(field).toEqual({ busy: 'true', waits: ['true', 'true'], count: '2', focused: true });
  await browser.keyboard.press('Enter');
  await browser.evaluate(() => document.querySelector<HTMLButtonElement>('main .stepper button[aria-label="أقل"]')!.click());
  answer.resolve({ status: 200, json: changed(3) });
  await expect.poll(field).toEqual({ busy: null, waits: [null, null], count: '3', focused: true });
  expect(sent).toEqual(['plus-one']);

  // A failure ends the wait too, and says so once.
  answer = Promise.withResolvers();
  await browser.keyboard.press('Enter');
  await browser.keyboard.press('Enter');
  answer.resolve({ status: 500, json: {} });
  await expect(row(screen).getByText(SERVER_ERROR)).toHaveCount(1);
  await expect.poll(field).toEqual({ busy: null, waits: [null, null], count: '3', focused: true });
  expect(sent).toEqual(['plus-one', 'plus-one']);
});

test('Enter in the coupon field applies the coupon once', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = mainOf(screen);
  await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 200, json: counted(1) }));
  const codes: string[] = [];
  const held = Promise.withResolvers<void>();
  await browser.route('**/api/customers/carts/apply-coupon', async (route) => {
    codes.push(JSON.parse(route.request.postData!).code);
    await held.promise;
    return codes.length < 3 ? route.fulfill({ status: 404, json: { message: 'Coupon not found for your account.' } }) : route.fulfill({ status: 500, json: {} });
  });
  await app.open('/cart');
  const coupon = main.getByLabel('كوبون الخصم'), refused = main.getByText('الكوبون غير صالح أو غير متاح لحسابك.');
  await coupon.fill('NOPE179', { timeout: 10_000 });
  await browser.keyboard.press('Enter');
  await expect.poll(() => codes.length).toBe(1);
  await browser.keyboard.press('Enter');
  held.resolve();
  await expect.soft(refused).toBeVisible({ timeout: 10_000 });
  await expect.soft(coupon).toBeFocused();
  await expect.soft(browser).toHaveURL('/cart');
  expect(codes).toEqual(['NOPE179']);

  // «تطبيق» after a refused code leads back to the field, and after a failure it keeps the focus for another try.
  const apply = main.getByRole('button', 'تطبيق');
  await apply.focus();
  await browser.keyboard.press('Enter');
  await expect.poll(() => codes.length).toBe(2);
  await expect(refused).toBeVisible();
  await expect(coupon).toBeFocused();
  await apply.focus();
  await browser.keyboard.press('Enter');
  await expect(trouble(screen, SERVER_ERROR)).toBeVisible({ timeout: 10_000 });
  await expect(apply).toBeFocused();
});

test('the header shows an empty cart after its last product goes, also when the server cannot count again', { session: 'customer' }, async ({ app, browser, screen }) => {
  await app.open('/');
  await emptyCart(browser);
  try {
    await addProductToCart(browser, PRODUCT);
    await app.open('/cart');
    await expect(row(screen)).toHaveCount(1, { timeout: 10_000 });
    await expect(cartLink(screen, 1)).toBeVisible();
    await browser.route(CART_SUMMARY, (route) => route.fulfill({ status: 500, json: {} }));
    await remove(screen).tap();
    await expect.soft(cartLink(screen, 0)).toBeVisible({ timeout: 10_000 });
    await expect.soft(mainOf(screen).getByText('سلتك فارغة.')).toBeVisible();
  } finally {
    await emptyCart(browser);
  }
});

test('the cart stays on the screen, and the focus on its button, while it is read again', { session: 'customer' }, async ({ app, browser, screen }) => {
  let next = Promise.resolve();
  let reads = 0;
  await browser.route(CART_SUMMARY, async (route) => {
    reads += 1;
    await next;
    return route.fulfill({ status: 200, json: counted(2) });
  });
  await browser.route('**/api/customers/product-carts/plus-one', (route) => route.fulfill({ status: 409, json: { code: 'insufficient_stock' } }));
  await app.open('/cart');
  await expect(more(screen)).toBeVisible({ timeout: 10_000 });
  await more(screen).focus();
  const held = Promise.withResolvers<void>();
  next = held.promise;
  const before = reads;
  await browser.keyboard.press('Enter');
  await expect.poll(() => reads).toBeGreaterThan(before);
  try {
    await expect.soft(row(screen)).toBeVisible();
    await expect.soft(more(screen)).toBeFocused();
  } finally {
    held.resolve();
  }
  await expect.soft(row(screen)).toContainText(NOT_ENOUGH);
  await expect.soft(more(screen)).toBeFocused();
  await expect.soft(more(screen)).toBeEnabled();
});
