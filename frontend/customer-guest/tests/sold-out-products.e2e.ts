import { test } from '@e2e-dev/web';
import type { Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import type { Locator } from 'e2e';
import { confirmButton, stepTitle } from './support/checkout.ts';
import { customerRequest } from './support/customer-api.ts';
import { budgetField, describeLine, next, pickProduct, productButton, quantityField, requestLine, reviewed, stepHeading } from './support/customOrderForm.ts';
import { readIn } from './support/header.ts';
import { card, cardNames, heart, productLink } from './support/shop.ts';

// #375 «غير متوفر حالياً»: a visible product without online stock (E2ECustomerShopAvailabilitySeeder)
// has its own shop section and page, stays in the wishlist, and is asked for as a custom order.
const TEAPOT = 'E2E Sold Out Teapot';
const DETAILS = 'An engraved brass teapot with a wooden handle.';
const NOW = 'غير متوفر حالياً';
const OFFER = 'نصنع لك مثله حسب الطلب، وقد يستغرق ذلك حتى شهر.';
const ASK = 'اطلبه كطلب مخصص';
const NOTE = /يمكنك طلب منتج مشابه كطلب مخصص\.$/;
const EMPTY_LINE = 'اكتب ما تريده، أو اختر منتجاً من المتجر.';
const PRICE = /\$\s?\d/;

/** The section of the shop, and the way back out of it. */
const section = (main: Locator) => main.getByRole('heading', 'غير متوفرة حالياً', { level: 1 });
const toSection = (main: Locator) => main.getByRole('link', 'منتجات غير متوفرة حالياً', { exact: true });
const lowest = (main: Locator) => main.getByRole('group', 'السعر').getByRole('textbox', /^من/);

async function catalogProducts(baseUrl: string) {
  const response = await fetch(new URL('/api/customers/products', baseUrl));
  const { data } = await response.json() as { data: { products: { id: number; name: string; in_stock: boolean }[] } };
  return data.products;
}

async function teapotId(baseUrl: string): Promise<number> {
  const teapot = (await catalogProducts(baseUrl)).find((product) => product.name === TEAPOT);
  if (!teapot || teapot.in_stock) throw new Error('The sold-out fixture is missing or in stock.');
  return teapot.id;
}

const useEnglish = (browser: Browser) => browser.addInitScript(() => {
  if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
});

test('the sold-out section lists only sold-out products, without prices or saving', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The price range and price orders do not apply to products without a price.
  await app.open('/shop?sold_out=1&min_price=100&sort=price-asc');
  await expect(section(main)).toBeVisible();
  await expect(cardNames(browser)).toHaveText([TEAPOT]);
  const teapot = card(browser, TEAPOT);
  await expect(teapot).toContainText(NOW);
  await expect(teapot).not.toContainText(PRICE);
  await expect(teapot.getByRole('button')).toHaveCount(0);
  // An address with a choice opens the choices.
  await expect(main.getByRole('button', 'تصفية وترتيب')).toHaveAttribute('aria-expanded', 'true');
  await expect(main.getByRole('group', 'الترتيب').getByRole('button')).toHaveText(['الأحدث', 'الأعلى تقييماً']);
  await expect(main.getByRole('group', 'السعر')).toHaveCount(0);

  await productLink(main, TEAPOT).tap();
  await expect(browser).toHaveURL(`/products/${await teapotId(app.baseUrl)}`);
  await expect(main.getByText(OFFER)).toBeVisible();
});

test('the shop leads to the sold-out section and back to the available products', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  const clear = main.getByRole('button', 'مسح التصفية');
  await app.open('/shop?min_price=1');
  await expect(main.getByRole('heading', 'المتجر', { level: 1 })).toBeVisible();
  await expect(lowest(main)).toHaveValue('1');
  await toSection(main).tap();
  await expect(browser).toHaveURL('/shop?sold_out=1');
  await expect(section(main)).toBeVisible();
  await expect(main.getByText(NOTE)).toBeVisible();
  await expect(lowest(main)).toHaveCount(0);
  await expect(clear).toHaveCount(0);
  // The section is a place of its own: clearing its filters stays in it.
  await main.getByRole('group', 'التقييم').getByRole('button', '4 فأكثر').tap();
  await expect(main.getByText('لا توجد منتجات بهذا الاختيار.')).toBeVisible();
  await expect(main.getByText(NOTE)).toHaveCount(0);
  await clear.tap();
  await expect(browser).toHaveURL('/shop?sold_out=1');
  await expect(productLink(main, TEAPOT)).toBeVisible();
  await main.getByRole('link', 'المنتجات المتوفرة', { exact: true }).tap();
  await expect(browser).toHaveURL('/shop');
  await expect(lowest(main)).toBeVisible();
  await expect(productLink(main, 'Mosaic Mirror')).toBeVisible();
  await expect(productLink(main, TEAPOT)).toHaveCount(0);
});

test('the shop on a phone leads to the sold-out section, which says so when nothing is sold out', async ({ app, browser, screen }) => {
  await useEnglish(browser);
  await browser.setViewport({ width: 390, height: 844 });
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/search?sold_out=1', async (route) => {
    const response = await route.fetch();
    const body = await response.json<{ data: { products: unknown[] } }>();
    body.data.products = [];
    await route.fulfill({ status: response.status, json: body });
  });
  await app.open('/shop');
  await main.getByRole('link', 'Products currently unavailable', { exact: true }).tap();
  await expect(main.getByRole('heading', 'Not available right now', { level: 1 })).toBeVisible();
  await expect(main.getByText('Every product in the shop is available now.')).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a sold-out product shows no price or purchase and is sent as a custom order', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open(`/products/${id}`);
  await expect(main.getByRole('heading', TEAPOT, { level: 1 })).toBeVisible();
  const details = browser.locator('main .piece-top');
  await expect(details.getByText(NOW, { exact: true })).toBeVisible();
  await expect(details.getByText(OFFER)).toBeVisible();
  await expect(main.getByText(DETAILS)).toBeVisible();
  await expect(main.getByText(/^لا تقييمات لهذا المنتج بعد/)).toBeVisible();
  await expect(details).not.toContainText(PRICE);
  await expect(details.getByRole('group', /^كمية|^الكمية/)).toHaveCount(0);
  await expect(details.getByRole('button', /السلة/)).toHaveCount(0);
  await expect(heart(details, TEAPOT)).toHaveCount(0);

  await main.getByRole('link', ASK).tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id}`);
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  await expect(productButton(main, 1)).toContainText(TEAPOT);
  await expect(requestLine(main, 1)).not.toContainText(PRICE);

  await next(main, 'الميزانية والصورة');
  await budgetField(main).fill('90');
  await next(main, 'مراجعة وإرسال');
  await expect(reviewed(browser, 'المنتج')).toContainText(TEAPOT);
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders'),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;
  expect(sent.type).toBe('custom');
  expect(sent.items).toHaveLength(1);
  expect(sent.items[0]).toMatchObject({ product: { id }, quantity: 1 });
  await expect(main.getByRole('heading', 'وصلنا طلبك', { level: 1 })).toBeVisible();
});

test('a sold-out product that arrives late replaces the complaint about its empty line', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  const held = Promise.withResolvers<void>();
  await browser.route('**/api/customers/products/details', async (route) => {
    await held.promise;
    await route.continue();
  });
  const complaint = main.getByText(EMPTY_LINE);
  try {
    await app.open(`/custom-order?product=${id}`);
    await expect(stepHeading(main, 'المنتج')).toBeVisible();
    await expect(requestLine(main, 1).getByRole('button', 'جارٍ تحميل المنتج…')).toBeVisible();
    await main.getByRole('button', /^التالي: /).tap();
    await expect(complaint).toBeVisible();
  } finally {
    held.resolve();
  }
  await expect(productButton(main, 1)).toContainText(TEAPOT);
  await expect(complaint).toHaveCount(0);
});

test('a sold-out product that fails to load says so, and loads on a retry', { session: 'customer' }, async ({ app, browser, screen }) => {
  await useEnglish(browser);
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  let down = true;
  await browser.route('**/api/customers/products/details', (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  const failure = main.getByRole('alert').filter({ hasText: 'Could not load the product' });
  await app.open(`/custom-order?product=${id}`);
  await expect(failure).toContainText('You can choose another product, or choose Other and describe what you want.');
  const retry = failure.getByRole('button', 'Try again');
  await retry.tap();
  await expect(failure).toBeVisible();
  down = false;
  await retry.tap();
  const chosen = main.getByRole('button', new RegExp(`${TEAPOT}.*Change the product$`));
  await expect(chosen).toBeVisible();
  await expect(failure).toHaveCount(0);
  await expect(chosen).toBeFocused();
});

test('the customer goes on without the sold-out products that did not load', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await browser.route('**/api/customers/products/details', (route) => (
    route.fulfill({ status: route.request.postData?.includes('888888') ? 404 : route.request.postData?.includes('999999') ? 422 : 500, json: {} })));
  // The server's answers for a hidden and a deleted product (product-gallery.e2e.ts): asking again cannot help.
  await app.open(`/custom-order?product=${id},888888,999999&quantity=2,1,1`);
  const failure = main.getByRole('alert').filter({ hasText: 'تعذّر تحميل المنتجات' });
  await expect(failure).toContainText('تستطيع اختيار منتج آخر، أو اختيار «أخرى» ووصف ما تريده.');
  await expect(failure.getByRole('button', 'إعادة المحاولة')).toBeVisible();
  await expect(quantityField(main, 1)).toHaveValue('2');

  await pickProduct(screen, main, 1, 'أخرى');
  await describeLine(main, 1, 'إبريق نحاسي محفور');
  // The retry is gone with the one that could load.
  await expect(failure).toBeVisible();
  await expect(main.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await main.getByRole('button', 'إزالة المنتج 3').tap();
  await expect(main.getByText('تعذّر تحميل المنتج', { exact: true })).toBeVisible();
  await main.getByRole('button', 'إزالة المنتج 2').tap();
  await expect(main.getByText(/تعذّر تحميل المنتج/)).toHaveCount(0);
  await next(main, 'الميزانية والصورة');
});

test('checkout offers to make the sold-out products it refuses, in the cart\'s quantities', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  const line = (lineId: number, product: { id: number; name: string }, count: number) => ({
    id: lineId, product_id: product.id, product, count, sum_price: 0, current_unit_price: 0, current_sum_price: 0,
    in_stock: false, quantity_available: false, max_quantity: 5, customer_visible: true, allocations: [],
  });
  const lines = [line(9201, { id, name: TEAPOT }, 2)];
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ status: 200, json: { data: {
    cart: { id: 9200 }, payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', items_count: lines.length, product_carts: lines,
    subtotal: 0, discount: 0, shipping_cost: 0, wrapping_cost: 0, total: 0, price_review_required: false,
  } } }));
  const refusal = main.getByRole('alert').filter({ hasText: TEAPOT });
  const refused = async () => {
    await app.open('/checkout');
    await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
    await confirmButton(screen).tap();
  };
  await refused();
  // The cart line carries its order limit, which does not help here.
  await expect(refusal.getByRole('listitem')).toHaveText([TEAPOT]);
  await expect(refusal.getByRole('paragraph')).toHaveText([
    'منتجات غير متوفرة حالياً',
    'لإتمام طلبك، أزله من السلة.',
    'اطلبه على حدة لنصنعه لك، وقد يستغرق ذلك شهراً.',
    'تريد منتجاتك كلها معاً؟ تواصل معنا.',
  ]);
  await expect(refusal.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', `/contact?product=${id}`);
  await expect(refusal.getByRole('link', 'العودة للسلة')).toHaveAttribute('href', '/cart');
  await readIn(screen, 'en');
  await expect(refusal.getByRole('paragraph')).toHaveText([
    'Products currently unavailable',
    'Remove it from your cart to complete your order.',
    "Order it separately and we'll make it for you. This can take up to a month.",
    'Want everything together? Contact us.',
  ]);
  await expect(refusal.getByRole('link', 'Order it separately')).toHaveAttribute('href', `/custom-order?product=${id}&quantity=2`);
  await readIn(screen, 'ar');

  const other = (await catalogProducts(app.baseUrl)).find((product) => product.id !== id)!;
  lines.push(line(9202, other, 3));
  await refused();
  await refusal.getByRole('link', 'اطلبها على حدة').tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id},${other.id}&quantity=2,3`);
  for (const [n, name, quantity] of [[1, TEAPOT, '2'], [2, other.name, '3']] as const) {
    await expect(productButton(main, n)).toContainText(name);
    await expect(quantityField(main, n)).toHaveValue(quantity);
  }
});

test('checkout names a product hidden during the order once, and does not offer to make it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The same product on two lines, which the server refuses one by one (OrderStockAllocator).
  const hidden = { in_stock: false, quantity_available: false, customer_visible: false };
  const line = (id: number) => ({
    id, product_id: 78, product: { id: 78, name: 'إبريق نحاسي' }, count: 1, sum_price: 35, current_unit_price: 35, current_sum_price: 35,
    in_stock: true, quantity_available: true, customer_visible: true, max_quantity: 5, allocations: [],
  });
  let lines = [line(9301), line(9302)];
  await browser.route('**/api/customers/cart-summary', (route) => route.fulfill({ status: 200, json: { data: {
    cart: { id: 9300 }, payment_method: 'cash_on_delivery', payment_method_label: 'الدفع عند الاستلام', items_count: 2, product_carts: lines,
    subtotal: 70, discount: 0, shipping_cost: 0, wrapping_cost: 0, total: 70, price_review_required: false,
  } } }));
  await browser.route('**/api/customers/checkout', (route) => {
    lines = lines.map((item) => ({ ...item, ...hidden }));
    const refused = { product_id: 78, name: 'إبريق نحاسي' };
    return route.fulfill({ status: 409, json: { code: 'insufficient_stock', data: { unavailable_items: [refused, refused] } } });
  });
  await app.open('/checkout');
  await expect(stepTitle(screen, 'راجع طلبك وأكّده')).toBeVisible({ timeout: 10_000 });
  await confirmButton(screen).tap();
  const refusal = main.getByRole('alert').filter({ hasText: 'إبريق نحاسي' });
  await expect(refusal.getByRole('listitem')).toHaveText(['إبريق نحاسي']);
  await expect(refusal.getByRole('paragraph')).toHaveText(['منتجات غير متوفرة حالياً', 'لإتمام طلبك، أزله من السلة.', 'تريد منتجاتك كلها معاً؟ تواصل معنا.']);
  await expect(refusal.getByRole('link')).toHaveText(['تواصل معنا', 'العودة للسلة']);
});

test('a retry does not repeat a product picked by hand, and a picture of another product stays out of the request', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  let down = true;
  await browser.route('**/api/customers/products/details', (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  let sceneReads = 0;
  await browser.route('**/storage/scenes/old-scene.png', (route) => {
    sceneReads += 1;
    return route.fulfill({ path: 'tests/fixtures/reference.png' });
  });
  await app.open('/');
  const owner = (await customerRequest(browser, '/api/customers/me')).body.data.user.id;
  await browser.evaluate((owner: number) => {
    sessionStorage.setItem('damascene.scene.picture', JSON.stringify({ owner, picture: { address: '/storage/scenes/old-scene.png', product: 999_999 } }));
  }, owner);
  await app.open(`/custom-order?product=${id}`);
  const retry = main.getByRole('button', 'إعادة المحاولة');
  await expect(retry).toBeVisible();
  await expect(requestLine(main, 1).getByRole('textbox', /صِف ما تحتاجه/)).toHaveValue('');
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await pickProduct(screen, main, 2, TEAPOT);
  down = false;
  await retry.tap();
  await expect(requestLine(main, 2)).toHaveCount(0);
  await expect(productButton(main, 1)).toContainText(TEAPOT);
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText(/أضف صورة/)).toBeVisible();
  await expect(main.getByText('أضفنا الصورة التي صنعتها للمنتج في غرفتك')).toHaveCount(0);
  expect(sceneReads).toBe(0);
});

test('a guest signs in and returns to the custom order with the sold-out product chosen', async ({ app, browser, screen }) => {
  await useEnglish(browser);
  const customer = credentials.user('customer');
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open(`/products/${id}`);
  await expect(main.getByText('Not available right now', { exact: true })).toBeVisible();
  await expect(main.getByText('We can make one like it for you, and that can take up to a month.')).toBeVisible();
  // Everything about it stays inside the narrowest phone.
  await browser.setViewport({ width: 320, height: 844 });
  expect(await browser.evaluate(async () => {
    await document.fonts.ready;
    const gone = document.querySelector<HTMLElement>('main .piece-gone')!, link = gone.querySelector('a')!;
    return { page: document.documentElement.scrollWidth - innerWidth, offer: gone.scrollWidth - gone.clientWidth, link: link.scrollWidth - link.clientWidth };
  })).toEqual({ page: 0, offer: 0, link: 0 });
  await main.getByRole('link', 'Ask for it as a custom order').tap();
  // What will be asked stands here before signing in, and the product waits.
  await expect(browser).toHaveURL(`/custom-order?product=${id}`);
  await main.getByRole('link', /One, as you describe it/).tap();
  await expect(browser).toHaveURL('/login');
  await main.getByLabel('Email address').fill(customer.username);
  await main.getByRole('textbox', 'Password').fill(customer.password);
  await main.getByRole('button', 'Sign in', { exact: true }).tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id}`);
  await expect(main.getByRole('button', new RegExp(`${TEAPOT}.*Change the product$`))).toBeVisible();
});

test('a saved product that sold out stays in the wishlist until the customer removes it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open('/');
  const saved = await customerRequest(browser, '/api/customers/wish-lists', 'POST', { product_id: id });
  expect([200, 201]).toContain(saved.status);
  await app.open('/wishlist');
  const place = main.getByRole('listitem').filter({ hasText: TEAPOT });
  await expect(place).toContainText(NOW);
  await expect(place).not.toContainText(PRICE);
  await place.getByRole('link', TEAPOT, { exact: true }).tap();
  await expect(browser).toHaveURL(`/products/${id}`);
  await expect(main.getByText(OFFER)).toBeVisible();
  // Its heart is here because it is saved.
  await expect(heart(browser.locator('main .piece-gone'), TEAPOT)).toHaveAttribute('aria-pressed', 'true');

  await browser.back();
  const [removed] = await Promise.all([
    browser.waitForResponse('**/api/customers/wish-lists/*'),
    place.getByRole('button', `إزالة من المفضلة: ${TEAPOT}`).tap(),
  ]);
  expect(removed.status).toBe(200);
  // Its place waits, in case the press was a mistake, and is gone the next time.
  await expect(place.getByRole('button', `إعادته إلى المفضلة: ${TEAPOT}`)).toBeVisible();
  await browser.reload();
  await expect(main.getByRole('heading', 'المفضلة', { level: 1 })).toBeVisible();
  await expect(main.getByRole('listitem').first()).toBeVisible({ timeout: 10_000 });
  await expect(place).toHaveCount(0);
});
