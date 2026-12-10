import { test } from '@e2e-dev/web';
import { credentials, expect } from 'e2e';

// Rama (customer1@example.com, CustomerActivitySeeder.php) keeps the Copper Tray
// in her wishlist, which customer-session-lifecycle.e2e.ts reads. Each test here
// adds a product and removes it again, so her list ends as it started.
const MIRROR = { name: 'Mosaic Mirror', page: 'الصفحة ٢' };
const WISHLIST_ROW = '**/api/customers/wish-lists/*';

test('a customer removes a product from the wishlist, and it stays removed after a reload', async ({ app, browser, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');

  await app.open('/');
  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await header.getByRole('navigation', 'التنقل الرئيسي').getByRole('button', 'المتجر').tap();
  await main.getByRole('button', MIRROR.page).tap();
  await main.getByRole('list', 'المنتجات').getByRole('button', MIRROR.name).tap();
  await expect(main.getByRole('heading', MIRROR.name, { level: 1 })).toBeVisible({ timeout: 10_000 });
  await main.getByRole('button', 'أضف للمفضلة').tap();
  await expect(main.getByText('تم إضافة المنتج للمفضلة بنجاح', { exact: false })).toBeVisible({ timeout: 10_000 });

  await header.getByRole('button', 'المفضلة').tap();
  await expect(main.getByRole('heading', 'قائمة المفضلة')).toBeVisible();
  const remove = main.getByRole('button', `إزالة ${MIRROR.name} من المفضلة`);
  await expect(remove).toBeVisible({ timeout: 10_000 });

  // A failed removal keeps the product and says so.
  await browser.route(WISHLIST_ROW, (route) => (
    route.request.method === 'DELETE' ? route.fulfill({ status: 500, json: { message: 'Server Error' } }) : route.fallback()
  ));
  await remove.tap();
  await expect(main.getByRole('alert').getByText('تعذّرت إزالة المنتج من المفضلة، حاول مرة أخرى.')).toBeVisible({ timeout: 10_000 });
  await expect(remove).toBeVisible();
  await browser.unroute(WISHLIST_ROW);

  const [removed] = await Promise.all([
    browser.waitForResponse(WISHLIST_ROW),
    remove.tap(),
  ]);
  expect(removed.status).toBe(200);
  await expect(remove).toHaveCount(0);
  await expect(main.getByRole('alert')).toHaveCount(0);

  await browser.reload();
  await expect(main.getByRole('button', 'إزالة Copper Tray من المفضلة')).toBeVisible({ timeout: 10_000 });
  await expect(remove).toHaveCount(0);
});

test('the heart on a product card saves the product to the wishlist, and asks a visitor to sign in', async ({ app, screen }) => {
  const header = screen.getByRole('banner');
  const main = screen.getByRole('main');
  const customer = credentials.user('customer');
  // The card shows its heart on hover or focus; focus reaches it the same way a keyboard does.
  const tapVaseHeart = async () => {
    await header.getByRole('button', 'البحث').tap();
    await main.getByLabel('ابحث عن منتج').fill('Ceramic Vase');
    await main.getByRole('button', 'بحث').tap();
    const card = main.getByRole('button', 'Ceramic Vase');
    await expect(card).toBeVisible({ timeout: 10_000 });
    const heart = card.getByRole('button', 'إضافة للمفضلة');
    await heart.focus();
    await heart.tap();
  };

  await app.open('/');
  await tapVaseHeart();
  await expect(screen.getByRole('alert').filter({ hasText: 'سجّل الدخول لتحفظ المنتجات في المفضلة.' })).toBeVisible();

  await header.getByRole('button', 'الدخول').tap();
  await main.getByLabel('البريد الإلكتروني').fill(customer.username);
  await main.getByLabel('كلمة المرور').fill(customer.password);
  await main.getByRole('button', 'تسجيل الدخول').tap();
  await expect(header.getByRole('button', 'حسابي')).toBeVisible({ timeout: 10_000 });

  await tapVaseHeart();
  await expect(screen.getByRole('alert').filter({ hasText: 'أُضيف المنتج إلى المفضلة.' })).toBeVisible({ timeout: 10_000 });

  // The saved product is on the wishlist page; removing it leaves Rama's list as it was.
  await header.getByRole('button', 'المفضلة').tap();
  const remove = main.getByRole('button', 'إزالة Ceramic Vase من المفضلة');
  await expect(remove).toBeVisible({ timeout: 10_000 });
  await remove.tap();
  await expect(remove).toHaveCount(0);
});

test('on a phone the card heart shows and takes a tap without hover or focus', async ({ app, browser, screen }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  const heart = screen.getByRole('main').getByRole('button', 'Damascus Lantern').getByRole('button', 'إضافة للمفضلة');
  await expect(heart).toBeAttached({ timeout: 10_000 });
  // Playwright counts an element at opacity 0 as visible, so read what the eye and the finger get.
  await expect.poll(() => browser.evaluate(() => {
    const button = document.querySelector('[aria-label="Damascus Lantern"] button[aria-label="إضافة للمفضلة"]');
    const actions = button ? getComputedStyle(button.parentElement as Element) : null;
    return actions && { opacity: actions.opacity, pointerEvents: actions.pointerEvents };
  })).toEqual({ opacity: '1', pointerEvents: 'auto' });
  await heart.tap();
  await expect(screen.getByRole('alert').filter({ hasText: 'سجّل الدخول لتحفظ المنتجات في المفضلة.' })).toBeVisible();
});

test('the wishlist page names each product\'s category and strikes an old price only when it is higher', { session: 'customer' }, async ({ app, browser, screen }) => {
  const main = screen.getByRole('main');
  const tray = main.getByRole('button', 'Copper Tray');
  // Copper Tray's old price, as the server sends it, made equal to its price: no longer a discount.
  let trayPrice = '';
  await browser.route('**/api/customers/wish-lists', async (route) => {
    if (route.request.method !== 'GET') return route.fallback();
    const upstream = await route.fetch();
    const body = await upstream.json();
    for (const row of body.data.wish_lists) {
      if (row.product.name === 'Copper Tray') {
        row.product.old_price = row.product.new_price;
        trayPrice = `${Number.parseFloat(row.product.new_price)} $`;
      }
    }
    return route.fulfill({ status: upstream.status, json: body });
  });

  await app.open('/');
  await screen.getByRole('banner').getByRole('button', 'المفضلة').tap();
  await expect(tray).toBeVisible({ timeout: 10_000 });
  await expect(tray.getByText('Traditional Gifts')).toBeVisible();
  await expect(tray.getByText(trayPrice)).toHaveCount(1);
});
