import { test, type Browser } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';
import { customerRequest } from './support/customer-api.ts';
import { next, requestLine, stepHeading } from './support/customOrderForm.ts';

// #375 «غير متوفر حالياً»: a visible product without online stock (E2ECustomerShopAvailabilitySeeder)
// has its own shop section and page, stays in the wishlist, and is asked for as a custom order.
const TEAPOT = 'E2E Sold Out Teapot';
const DETAILS = 'An engraved brass teapot with a wooden handle.';
const OFFER = 'هذا المنتج غير متوفر حالياً، ويمكننا صنع منتج مثله لك. يستغرق الصنع وقتاً أطول، وقد يصل إلى شهر.';
const ASK = 'اطلب منتجاً مثله';
const PRICE = /\$\s?\d/;

async function teapotId(baseUrl: string): Promise<number> {
  const response = await fetch(new URL('/api/customers/products', baseUrl));
  const { data } = await response.json() as { data: { products: { id: number; name: string; in_stock: boolean }[] } };
  const teapot = data.products.find((product) => product.name === TEAPOT);
  if (!teapot || teapot.in_stock) throw new Error('The sold-out fixture is missing or in stock.');
  return teapot.id;
}

const useEnglish = (browser: Browser) => browser.addInitScript(() => {
  if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
});

test('the sold-out section lists only sold-out products, without prices or saving', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // The price range and price orders do not apply to products without a price.
  await app.open('/shop?sold_out=1&min_price=10&sort=price-asc');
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

test('a guest signs in and returns to the custom order with the sold-out product chosen', async ({ app, browser, screen }) => {
  await useEnglish(browser);
  const customer = credentials.user('customer');
  const main = screen.getByRole('main');
  const id = await teapotId(app.baseUrl);
  await app.open(`/products/${id}`);
  await expect(main.getByText('This product is currently unavailable, but we can make one like it for you. Making it takes longer, up to a month.')).toBeVisible();
  await expect(main.getByText('Out of stock', { exact: true })).toBeVisible();
  await main.getByRole('button', 'Request one like it').tap();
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
