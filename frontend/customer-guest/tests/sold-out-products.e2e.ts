import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { customerRequest } from './support/customer-api.ts';
import { describeLine, next, pickProduct, requestLine, stepHeading } from './support/customOrderForm.ts';

// #375 «غير متوفر حالياً»: a visible product without online stock (E2ECustomerShopAvailabilitySeeder)
// has its own shop section and page, stays in the wishlist, and is asked for as a custom order.
const TEAPOT = 'E2E Sold Out Teapot';
const DETAILS = 'An engraved brass teapot with a wooden handle.';
const OFFER = 'هذا المنتج غير متوفر حالياً، ولكن يمكننا صنعه خصيصاً لك. يستغرق ذلك وقتاً أطول، وقد تصل المدة إلى شهر.';
const ASK = 'اطلبه لنصنعه من أجلك';
const NOTE = 'يمكنك اختيار أحد هذه المنتجات لنصنعه خصيصاً لك.';
const PRICE = /\$\s?\d/;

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
  await expect(main.getByRole('heading', 'منتجات غير متوفرة حالياً')).toBeVisible();
  const cards = main.getByRole('list', 'المنتجات').getByRole('listitem');
  await expect(cards).toHaveCount(1);
  const card = cards.first();
  await expect(card.getByRole('button', `${TEAPOT} (غير متوفر)`)).toBeVisible();
  await expect(card.getByText('غير متوفر', { exact: true })).toBeVisible();
  await expect(card).not.toContainText(PRICE);
  await expect(card.getByRole('button', 'إضافة للمفضلة')).toHaveCount(0);
  await expect(main.getByLabel('ترتيب حسب').getByRole('option')).toHaveText(['الأحدث', 'الأعلى تقييمًا']);

  await card.getByRole('button', `${TEAPOT} (غير متوفر)`).tap();
  await expect(browser).toHaveURL(`/products/${await teapotId(app.baseUrl)}`);
  await expect(main.getByText(OFFER)).toBeVisible();
});

test('the filters panel opens the sold-out section and goes back to the available products', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 1440, height: 900 });
  const main = screen.getByRole('main');
  const panel = main.getByRole('complementary', 'الفلاتر');
  const clear = panel.getByRole('button', 'مسح الفلاتر');
  const minimum = panel.getByLabel('أدنى سعر');
  await app.open('/shop?min_price=1');
  await expect(main.getByRole('heading', 'كل المنتجات')).toBeVisible();
  await panel.getByRole('button', 'منتجات غير متوفرة حالياً').tap();
  await expect(browser).toHaveURL('/shop?sold_out=1');
  await expect(main.getByRole('heading', 'منتجات غير متوفرة حالياً')).toBeVisible();
  await expect(main.getByText(NOTE)).toBeVisible();
  await expect(minimum).toHaveCount(0);
  await expect(clear).toBeDisabled();
  // The section is a place of its own: clearing its filters stays in it.
  await panel.getByRole('button', /^التقييم /).tap();
  await panel.getByRole('radio', '4 فأكثر').tap();
  await expect(main.getByRole('heading', 'لا توجد منتجات', { exact: true })).toBeVisible();
  await expect(main.getByText(NOTE)).toHaveCount(0);
  await clear.tap();
  await expect(browser).toHaveURL('/shop?sold_out=1');
  await expect(main.getByRole('button', `${TEAPOT} (غير متوفر)`)).toBeVisible();
  await panel.getByRole('button', 'المنتجات المتوفرة').tap();
  await expect(browser).toHaveURL('/shop');
  await expect(minimum).toBeVisible();
  await expect(main.getByRole('button', `${TEAPOT} (غير متوفر)`)).toHaveCount(0);
});

test('the phone filter sheet opens the sold-out section, which says so when nothing is sold out', async ({ app, browser, screen }) => {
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
  await main.getByRole('button', 'Filters').tap();
  const sheet = screen.getByRole('dialog', 'Filters');
  await sheet.getByRole('button', 'Products currently unavailable').tap();
  await expect(sheet).toBeHidden();
  await expect(main.getByRole('heading', 'Products currently unavailable')).toBeVisible();
  await expect(main.getByRole('heading', 'No unavailable products')).toBeVisible();
  expect(await browser.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('a sold-out product shows no price or purchase and is sent as a custom order', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open(`/products/${id}`);
  await expect(main.getByRole('heading', TEAPOT, { level: 1 })).toBeVisible();
  await expect(main.getByText('غير متوفر', { exact: true })).toBeVisible();
  await expect(main.getByText(DETAILS)).toBeVisible();
  await expect(main.getByText(OFFER)).toBeVisible();
  await expect(main.getByRole('heading', 'تقييمات العملاء')).toBeVisible();
  const details = browser.locator('[data-sold-out]');
  await expect(details).not.toContainText(PRICE);
  for (const name of ['سعر المنتج', 'الكمية']) await expect(details.getByRole('group', name)).toHaveCount(0);
  await expect(main.getByText('مجموع المنتجات')).toHaveCount(0);
  for (const name of ['أضف للسلة', 'أضف للمفضلة', 'في المفضلة']) await expect(details.getByRole('button', name)).toHaveCount(0);

  await main.getByRole('button', ASK).tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id}`);
  await expect(stepHeading(main, 'المنتج')).toBeVisible();
  const chosen = requestLine(main, 1).getByRole('button', new RegExp(TEAPOT));
  await expect(chosen).toContainText('غير متوفر حالياً');
  await expect(chosen).not.toContainText(PRICE);

  await next(main, 'الميزانية والصورة');
  await main.getByLabel('الميزانية التقريبية ($)').fill('90');
  await next(main, 'مراجعة وإرسال');
  await expect(main.getByText(TEAPOT)).toBeVisible();
  const [response] = await Promise.all([
    browser.waitForResponse('**/api/customers/special-orders'),
    main.getByRole('button', 'إرسال الطلب').tap(),
  ]);
  expect(response.status).toBe(201);
  const sent = (await response.json()).data.special_order;
  expect(sent.type).toBe('custom');
  expect(sent.items).toHaveLength(1);
  expect(sent.items[0]).toMatchObject({ product: { id }, quantity: 1 });
  await expect(main.getByRole('heading', 'أُرسل طلبك المخصص')).toBeVisible();
});

test('a sold-out product that arrives late replaces the complaint about its empty line', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  const held = Promise.withResolvers<void>();
  await browser.route('**/api/customers/products/details', async (route) => {
    await held.promise;
    await route.continue();
  });
  const complaint = main.getByText('اختر منتجاً، أو اختر «أخرى» وصِف ما تريده');
  try {
    await app.open(`/custom-order?product=${id}`);
    await expect(stepHeading(main, 'المنتج')).toBeVisible();
    await main.getByRole('button', 'التالي').tap();
    await expect(complaint).toBeVisible();
  } finally {
    held.resolve();
  }
  await expect(requestLine(main, 1).getByRole('button', new RegExp(TEAPOT))).toBeVisible();
  await expect(complaint).toHaveCount(0);
});

test('a sold-out product that fails to load says so, and loads on a retry', { session: 'customer' }, async ({ app, browser, screen }) => {
  await useEnglish(browser);
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  let down = true;
  await browser.route('**/api/customers/products/details', (route) => (down ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  const failure = main.getByRole('alert').filter({ hasText: 'Unable to load product' });
  await app.open(`/custom-order?product=${id}`);
  await expect(failure).toContainText('You can choose another product, or choose Other and describe what you want.');
  const retry = failure.getByRole('button', 'Try again');
  await retry.tap();
  await expect(failure).toBeVisible();
  down = false;
  await retry.tap();
  const chosen = main.getByRole('button', new RegExp(`${TEAPOT}.*Currently unavailable`));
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
  await expect(requestLine(main, 1).getByLabel('الكمية')).toHaveValue('2');

  await pickProduct(screen, main, 1, 'أخرى');
  await describeLine(main, 1, 'إبريق نحاسي محفور');
  // The retry is gone with the one that could load.
  await expect(failure).toBeVisible();
  await expect(main.getByRole('button', 'إعادة المحاولة')).toHaveCount(0);
  await main.getByRole('button', 'إزالة المنتج 3').tap();
  await expect(main.getByRole('heading', 'تعذّر تحميل المنتج', { exact: true })).toBeVisible();
  await main.getByRole('button', 'إزالة المنتج 2').tap();
  await expect(main.getByText('تعذّر تحميل المنتج')).toHaveCount(0);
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
  await app.open('/checkout');
  await main.getByRole('button', 'تأكيد الطلب').tap();
  // The cart line carries its order limit, which does not help here.
  await expect(refusal.getByRole('listitem')).toHaveText([TEAPOT]);
  await expect(refusal.getByRole('paragraph')).toHaveText([
    'لإتمام طلبك، أزله من السلة.',
    'اطلبه على حدة لنصنعه لك، وقد يستغرق ذلك شهراً.',
    'تريد منتجاتك كلها معاً؟ تواصل معنا.',
  ]);
  await expect(refusal.getByRole('link', 'تواصل معنا')).toHaveAttribute('href', `/contact?product=${id}`);
  const header = screen.getByRole('banner');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(refusal.getByRole('paragraph')).toHaveText([
    'Remove it from your cart to complete your order.',
    "Order it separately and we'll make it for you. This can take up to a month.",
    'Want everything together? Contact us.',
  ]);
  await expect(refusal.getByRole('link', 'Order it separately')).toHaveAttribute('href', `/custom-order?product=${id}&quantity=2`);
  await header.getByRole('radio', 'العربية').tap();
  // The owner's choice (23 Dec 2026): the button stands at the end of its row, left in Arabic.
  await browser.setViewport({ width: 1440, height: 900 });
  expect(await browser.evaluate(() => {
    const back = [...document.querySelectorAll('main [role=alert] button')].find((button) => button.textContent === 'العودة للسلة')!;
    return Math.round(back.getBoundingClientRect().left - back.parentElement!.getBoundingClientRect().left);
  })).toBe(0);

  const other = (await catalogProducts(app.baseUrl)).find((product) => product.id !== id)!;
  lines.push(line(9202, other, 3));
  await app.open('/checkout');
  await main.getByRole('button', 'تأكيد الطلب').tap();
  await refusal.getByRole('link', 'اطلبها على حدة').tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id},${other.id}&quantity=2,3`);
  for (const [n, name, quantity] of [[1, TEAPOT, '2'], [2, other.name, '3']] as const) {
    await expect(requestLine(main, n).getByRole('button', /^المنتج /)).toContainText(name);
    await expect(requestLine(main, n).getByLabel('الكمية')).toHaveValue(quantity);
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
  await main.getByRole('button', 'تأكيد الطلب').tap();
  const refusal = main.getByRole('alert').filter({ hasText: 'إبريق نحاسي' });
  await expect(refusal.getByRole('listitem')).toHaveText(['إبريق نحاسي']);
  await expect(refusal.getByRole('paragraph')).toHaveText(['لإتمام طلبك، أزله من السلة.', 'تريد منتجاتك كلها معاً؟ تواصل معنا.']);
  await expect(refusal.getByRole('link')).toHaveText(['تواصل معنا']);
});

test('a retry does not repeat a product picked by hand, and an old scene stays out of the request', { session: 'customer' }, async ({ app, browser, screen }) => {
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
  await browser.evaluate(() => {
    for (const [key, value] of [['Url', '/storage/scenes/old-scene.png'], ['Id', '1'], ['Prompt', 'غرفة جلوس']]) sessionStorage.setItem(`damascene.scene.referenceImage${key}`, value);
  });
  await app.open(`/custom-order?product=${id}`);
  const retry = main.getByRole('button', 'إعادة المحاولة');
  await expect(retry).toBeVisible();
  await expect(requestLine(main, 1).getByLabel('صِف ما تحتاجه')).toHaveValue('');
  await main.getByRole('button', 'أضف منتجاً آخر').tap();
  await pickProduct(screen, main, 2, TEAPOT);
  down = false;
  await retry.tap();
  await expect(requestLine(main, 2)).toHaveCount(0);
  await expect(requestLine(main, 1).getByRole('button', /^المنتج /)).toContainText(TEAPOT);
  await next(main, 'الميزانية والصورة');
  await expect(main.getByText('تم استخدام الصورة من محرر المشاهد')).toHaveCount(0);
  expect(sceneReads).toBe(0);
});

test('a guest signs in and returns to the custom order with the sold-out product chosen', async ({ app, browser, screen }) => {
  await useEnglish(browser);
  const customer = credentials.user('customer');
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open(`/products/${id}`);
  await expect(main.getByText('This product is currently unavailable, but we can make one especially for you. Crafting it takes longer and can take up to a month.')).toBeVisible();
  await expect(main.getByText('Out of stock', { exact: true })).toBeVisible();
  // The longest button text stays on one line inside its box on the narrowest phone.
  await browser.setViewport({ width: 320, height: 844 });
  expect(await browser.evaluate(async () => {
    await document.fonts.ready;
    const details = document.querySelector<HTMLElement>('main [data-sold-out]')!;
    const button = details.querySelector('button')!;
    return { overflow: details.scrollWidth - details.clientWidth, height: button.offsetHeight, text: button.scrollWidth - button.clientWidth };
  })).toEqual({ overflow: 0, height: 46, text: 0 });
  await main.getByRole('button', 'Order it, made just for you').tap();
  await expect(browser).toHaveURL('/login');
  await main.getByLabel('Email address').fill(customer.username);
  await main.getByRole('textbox', 'Password').fill(customer.password);
  await main.getByRole('button', 'Sign in', { exact: true }).tap();
  await expect(browser).toHaveURL(`/custom-order?product=${id}`);
  await expect(main.getByRole('button', new RegExp(`${TEAPOT}.*Currently unavailable`))).toBeVisible();
});

test('a saved product that sold out stays in the wishlist until the customer removes it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open('/');
  const saved = await customerRequest(browser, '/api/customers/wish-lists', 'POST', { product_id: id });
  expect([200, 201]).toContain(saved.status);
  await app.open('/wishlist');
  const tile = main.getByRole('listitem').filter({ hasText: TEAPOT });
  await expect(tile.getByText('غير متوفر حالياً')).toBeVisible();
  await expect(tile).not.toContainText(PRICE);
  await tile.getByRole('button', TEAPOT, { exact: true }).tap();
  await expect(browser).toHaveURL(`/products/${id}`);
  await expect(main.getByText(OFFER)).toBeVisible();

  await browser.back();
  const [removed] = await Promise.all([
    browser.waitForResponse('**/api/customers/wish-lists/*'),
    tile.getByRole('button', `إزالة ${TEAPOT} من المفضلة`).tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(tile).toHaveCount(0);
});
