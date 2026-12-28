import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { signInAs } from './support/account.ts';
import { emptyCart } from './support/customer-api.ts';
import { cartLink, readIn } from './support/header.ts';
import { cardNames, productLink, searchFor } from './support/shop.ts';

const DETAILS = '**/api/customers/products/details';
const LIST = '**/api/customers/search*';

test('a visitor who adds a product to the cart signs in, and the cart opens with the product in it', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/');
  await searchFor(screen, 'Ceramic Vase');
  await productLink(main, 'Ceramic Vase').tap();
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف إلى السلة').tap();

  // The sign-in form, which names the product, not the server's «Unauthenticated.».
  await expect(main.getByRole('heading', 'تسجيل الدخول', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(main).toContainText('Ceramic Vase');
  await expect(main).not.toContainText('Unauthenticated');
  await signInAs(screen, 'customer');
  // What they asked for before signing in is in the cart now, once.
  await expect(browser).toHaveURL('/cart', { timeout: 10_000 });
  await expect(main.getByRole('heading', 'سلتك', { level: 1 })).toBeVisible();
  await expect(main.getByRole('listitem').filter({ hasText: 'Ceramic Vase' })).toContainText('$39', { timeout: 10_000 });
  await expect(cartLink(screen, 1)).toBeVisible();
  await emptyCart(browser);
});

test('the English document title uses the localized product heading', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await browser.route(DETAILS, async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    Object.assign(body.data.product, { name: 'صينية نحاسية', english_name: 'Round Copper Tray' });
    return route.fulfill({ status: upstream.status, json: body });
  });
  await app.open('/shop');
  const main = screen.getByRole('main');
  await productLink(main, 'Copper Tray').tap();
  await expect(main.getByRole('heading', 'Round Copper Tray', { level: 1 })).toBeVisible();
  await expect(browser).toHaveTitle('Round Copper Tray | Damascene Art');
});

test('the product price follows the catalog rule: an old price only when higher, and the old price when there is no new one', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main'), price = browser.locator('main .buy-price');
  let change: (product: Record<string, unknown>) => void = () => {};
  let newPrice = '', oldPrice = '';
  // The list knows the product too, so both answers follow the same change.
  await browser.route(DETAILS, async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    newPrice = `$${Number.parseFloat(body.data.product.new_price)}`;
    oldPrice = `$${Number.parseFloat(body.data.product.old_price)}`;
    change(body.data.product);
    return route.fulfill({ status: upstream.status, json: body });
  });
  const open = async () => {
    const [answered] = await Promise.all([browser.waitForResponse(DETAILS), app.open('/products/3')]);
    expect(answered.status).toBe(200);
    await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  };

  await open();
  await expect(price).toHaveText(`${newPrice}${oldPrice}`);
  await expect(browser.locator('main .buy-price s')).toHaveText(oldPrice);

  // The old price equals the price, so nothing is struck through.
  change = (product) => { product.old_price = product.new_price; };
  await open();
  await expect(price).toHaveText(newPrice);
  await expect(browser.locator('main .buy-price s')).toHaveCount(0);

  // A product saved with no new price sells at its old one, as the cart charges it.
  change = (product) => { product.new_price = null; };
  await open();
  await expect(price).toHaveText(oldPrice);
  await expect(browser.locator('main .buy-price s')).toHaveCount(0);
  await expect(main.getByText('$0', { exact: true })).toHaveCount(0);
  await expect(main).not.toContainText('NaN');
});

test('a product that failed to load loads again from «إعادة المحاولة»', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let failing = true;
  // The list of the shop would show the product without its own answer, so it does not arrive either.
  for (const request of [DETAILS, LIST]) await browser.route(request, (route) => (failing ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()));
  await app.open('/products/3');
  await expect(main.getByRole('heading', 'تعذّر تحميل المنتج')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('alert')).toHaveText(/\S/);
  await expect(main).not.toContainText('Server Error');
  failing = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
});

test('the category over the name opens the product\'s own category', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await app.open('/products/3');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('link', 'هدايا تقليدية', { exact: true }).tap();
  await expect(browser).toHaveURL(/\/categories\/\d+$/, { timeout: 10_000 });
  await expect(main.getByRole('heading', 'هدايا تقليدية', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(cardNames(browser).filter({ hasText: 'Copper Tray' })).toBeVisible({ timeout: 10_000 });
});

test('a refused quantity is explained in the language chosen after it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  await browser.route('**/api/customers/product-carts', (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 422, json: { errors: { count: ['internal validation'] } } })
    : route.fallback()));
  await app.open('/products/3');
  await main.getByRole('button', 'أضف إلى السلة').tap();
  await expect(main.getByText('اختر كمية صالحة.', { exact: true })).toBeVisible();
  await readIn(screen, 'en');
  await expect(main.getByText('Choose a valid quantity.', { exact: true })).toBeVisible();
  await expect(main).not.toContainText('internal validation');
});
