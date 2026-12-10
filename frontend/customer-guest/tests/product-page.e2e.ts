import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

const DETAILS = '**/api/customers/products/details';

async function openProduct(screen, name: string) {
  const main = screen.getByRole('main');
  await screen.getByRole('banner').getByRole('button', 'البحث').tap();
  await main.getByLabel('ابحث عن منتج').fill(name);
  await main.getByRole('button', 'بحث').tap();
  await main.getByRole('button', name).tap();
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

test('the product price follows the catalog rule: an old price only when higher, and never NaN', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  // No similar products, so every price on the page is this product's.
  await browser.route('**/api/customers/products/*/similar', (route) => route.fulfill({ status: 200, json: { data: { products: [] } } }));
  let change: (product: Record<string, unknown>) => void = (product) => { product.old_price = product.new_price; };
  let price = '';
  await browser.route(DETAILS, async (route) => {
    const upstream = await route.fetch();
    const body = await upstream.json();
    price = `${Number.parseFloat(body.data.product.new_price)} $`;
    change(body.data.product);
    return route.fulfill({ status: upstream.status, json: body });
  });

  await app.open('/');
  await openProduct(screen, 'Copper Tray');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  // The old price equals the price, so nothing is struck through.
  await expect(main.getByText(price, { exact: true })).toHaveCount(1);

  change = (product) => { product.new_price = null; };
  await browser.reload();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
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
  failing = false;
  await main.getByRole('button', 'إعادة المحاولة').tap();
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
});

test('the breadcrumb category opens the product\'s own category', async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');

  await app.open('/');
  await openProduct(screen, 'Copper Tray');
  await expect(main.getByRole('heading', 'Copper Tray', { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('navigation', 'مسار التنقل').getByRole('button', 'Traditional Gifts').tap();
  await expect(browser).toHaveURL(/\/categories\/\d+$/, { timeout: 10_000 });
  await expect(main.getByRole('heading', 'Traditional Gifts')).toBeVisible({ timeout: 10_000 });
  await expect(main.getByRole('button', 'Copper Tray')).toBeVisible({ timeout: 10_000 });
});
