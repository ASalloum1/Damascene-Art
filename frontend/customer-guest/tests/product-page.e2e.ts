import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const DETAILS = '**/api/customers/products/details';

async function openProduct(screen, name: string) {
  const main = screen.getByRole('main');
  await screen.getByRole('banner').getByRole('searchbox', 'البحث').press('Enter');
  await main.getByLabel('ابحث عن منتج').fill(name);
  await main.getByRole('button', 'بحث').tap();
  await main.getByRole('link', name).tap();
}

test('a visitor who adds a product to the cart signs in and comes back to the product', async ({ app, screen }) => {
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');

  await app.open('/');
  await openProduct(screen, 'Ceramic Vase');
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للسلة').tap();

  // The sign-in form, not the server's «Unauthenticated.».
  await expect(main.getByLabel('البريد الإلكتروني')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByText('Unauthenticated', { exact: false })).toHaveCount(0);
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(main.getByRole('heading', 'Ceramic Vase', { level: 1 })).toBeVisible({ timeout: 10_000 });
});

test('the English document title uses the localized product heading', async ({ app, browser, screen }) => {
  await browser.addInitScript(() => {
    if (location.origin !== 'null') localStorage.setItem('damascene.auth.customer.language.v1', 'en');
  });
  await browser.route(DETAILS, async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    Object.assign(body.data.product, { name: 'صينية نحاسية', english_name: 'Copper Tray' });
    return route.fulfill({ status: upstream.status, json: body });
  });
  await app.open('/shop');
  const main = screen.getByRole('main');
  await main.getByRole('link', 'Copper Tray').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible();
  await expect.poll(() => browser.evaluate(() => document.title)).toContain('Copper Tray');
});

test('the product price follows the catalog rule: an old price only when higher, and the old price when there is no new one', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const unit = main.getByRole('group', 'سعر المنتج');
  const currentDecoration = () => browser.evaluate(() => {
    const current = document.querySelector('main [aria-label="سعر المنتج"] span bdi')!;
    return getComputedStyle(current.parentElement!).textDecorationLine;
  });
  let change: (product: Record<string, unknown>) => void = (product) => { product.old_price = product.new_price; };
  let newPrice = '';
  let oldPrice = '';
  await browser.route(DETAILS, async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    newPrice = `$${Number.parseFloat(body.data.product.new_price)}`;
    oldPrice = `$${Number.parseFloat(body.data.product.old_price)}`;
    change(body.data.product);
    return route.fulfill({ status: upstream.status, json: body });
  });

  await app.open('/');
  await openProduct(screen, 'Copper Tray');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  // The old price equals the price, so nothing is struck through.
  await expect(unit.getByText(newPrice, { exact: true })).toHaveCount(1);
  await expect(browser.locator('main [role="group"][aria-label="سعر المنتج"] s')).toHaveCount(0);
  expect(await currentDecoration()).toBe('none');

  // A product saved with no new price sells at its old one, as the cart charges it.
  change = (product) => { product.new_price = null; };
  await browser.reload();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await expect(unit.getByText(oldPrice, { exact: true })).toHaveCount(1);
  await expect(browser.locator('main [role="group"][aria-label="سعر المنتج"] s')).toHaveCount(0);
  expect(await currentDecoration()).toBe('none');
  await expect(main.getByText('$0', { exact: true })).toHaveCount(0);
  await expect(main.getByText('NaN', { exact: false })).toHaveCount(0);
});

test('a product that failed to load loads again from «إعادة المحاولة»', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  let failing = true;
  await browser.route(DETAILS, (route) => (
    failing ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()
  ));

  await app.open('/');
  await openProduct(screen, 'Copper Tray');
  await expect(main.getByRole('heading', 'تعذّر تحميل المنتج')).toBeVisible({ timeout: 10_000 });
  // The catalog pages' own message, never the server's English one.
  await expect(main.getByText('حدث خطأ في الاتصال بالمتجر، حاول مرة أخرى بعد قليل')).toBeVisible();
  await expect(main.getByText('Server Error', { exact: false })).toHaveCount(0);
  failing = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
});

test('the breadcrumb category opens the product\'s own category', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await openProduct(screen, 'Copper Tray');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('navigation', 'مسار التنقل').getByRole('button', 'هدايا تقليدية').tap();
  await expect(browser).toHaveURL(/\/categories\/\d+$/, { timeout: 10_000 });
  await expect(main.getByRole('heading', 'هدايا تقليدية')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('link', 'Copper Tray')).toBeVisible({ timeout: 10_000 });
});

test('a refused quantity is explained in the language chosen after it', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const header = screen.getByRole('banner');
  await browser.route('**/api/customers/product-carts', (route) => (route.request.method === 'POST'
    ? route.fulfill({ status: 422, json: { errors: { count: ['internal validation'] } } })
    : route.fallback()));
  await app.open('/products/3');
  await main.getByRole('button', 'أضف للسلة').tap();
  await expect(main.getByRole('alert')).toHaveText('اختر كمية صالحة.');
  await header.getByRole('button', /قائمة الحساب/).tap();
  await header.getByRole('radio', 'English').tap();
  await expect(main.getByRole('alert')).toHaveText('Choose a valid quantity.');
});
